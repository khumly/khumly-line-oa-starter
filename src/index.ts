// LINE Official Account → your Khumly agent, on a Workers-compatible edge runtime (deployed with wrangler).
//
// Each LINE user gets their own Khumly session (kept in KV), text and photos both work, and answers that take longer
// than a webhook can wait are pushed later by a one-minute cron. Secrets: wrangler secret put … (see README.md).
import { Khumly, KhumlyError, type Content, type Event } from "@khumly/agent";

export interface Env {
  KHUMLY_API_KEY: string;
  LINE_CHANNEL_SECRET: string;
  LINE_CHANNEL_ACCESS_TOKEN: string;
  SESSIONS: KVNamespace;
  /** Optional: a model id from GET /v1/models. */
  KHUMLY_MODEL?: string;
}

interface LineEvent {
  type: string;
  replyToken?: string;
  webhookEventId?: string;
  deliveryContext?: { isRedelivery?: boolean };
  source?: { type: string; userId?: string };
  message?: { id: string; type: string; text?: string };
}

interface Pending {
  userId: string;
  sessionId: string;
  /** Events after this seq belong to the turn we wait for. */
  after: number;
  since: number;
}

const WAIT_SECONDS = 25; // the Worker may run ~30 s after answering LINE
const SESSION_TTL = 60 * 60 * 24 * 30; // a quiet chat starts over after 30 days
const PENDING_TTL = 60 * 60; // give up pushing after an hour
const RESET_WORDS = new Set(["/new", "/reset", "start over", "new chat"]);

export default {
  async fetch(req: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    if (req.method !== "POST") return new Response("Khumly LINE bridge is running");
    const raw = await req.text();
    if (!(await validSignature(raw, req.headers.get("x-line-signature"), env.LINE_CHANNEL_SECRET))) {
      return new Response("bad signature", { status: 401 });
    }
    const { events = [] } = JSON.parse(raw) as { events?: LineEvent[] };
    for (const ev of events) {
      // Answer LINE at once; the work continues in the background.
      ctx.waitUntil(handle(ev, env).catch((e) => console.error("event failed:", e instanceof KhumlyError ? `${e.status} ${e.code}` : String(e))));
    }
    return new Response("ok");
  },

  /** Every minute: push answers that were not ready within the webhook's time. */
  async scheduled(_ctl: ScheduledController, env: Env, ctx: ExecutionContext): Promise<void> {
    ctx.waitUntil(followUps(env));
  },
};

function khumly(env: Env): Khumly {
  // Few retries: a webhook has little time.
  return new Khumly({ apiKey: env.KHUMLY_API_KEY, maxRetries: 1, timeoutMs: (WAIT_SECONDS + 4) * 1000 });
}

async function handle(ev: LineEvent, env: Env): Promise<void> {
  if (ev.type !== "message" || !ev.message || !ev.replyToken) return;
  const userId = ev.source?.userId;
  if (!userId) return;
  // LINE may deliver an event again; handle each once.
  if (ev.webhookEventId) {
    const seenKey = `seen:${ev.webhookEventId}`;
    if (await env.SESSIONS.get(seenKey)) return;
    await env.SESSIONS.put(seenKey, "1", { expirationTtl: 3600 });
  }

  const k = khumly(env);
  let content: Content;
  if (ev.message.type === "text") {
    const text = (ev.message.text ?? "").trim();
    if (RESET_WORDS.has(text.toLowerCase())) {
      await env.SESSIONS.delete(`s:${userId}`);
      await reply(env, ev.replyToken, ["New conversation started. Ask away!"]);
      return;
    }
    content = text;
  } else if (ev.message.type === "image") {
    // A photo (a receipt, a product, a price list): fetch it from LINE and hand it to the agent.
    const img = await fetch(`https://api-data.line.me/v2/bot/message/${ev.message.id}/content`, {
      headers: { authorization: `Bearer ${env.LINE_CHANNEL_ACCESS_TOKEN}` },
    });
    if (!img.ok) throw new Error(`LINE content ${img.status}`);
    const mime = img.headers.get("content-type") ?? "image/jpeg";
    const up = await k.files.upload(await img.arrayBuffer(), { mime });
    content = [
      { type: "text", text: "A customer sent this photo. Please take a look and reply." },
      { type: "image", r2_key: up.r2_key, mime: up.mime },
    ];
  } else {
    await reply(env, ev.replyToken, ["For now I can read text and photos only."]);
    return;
  }

  await loading(env, userId);
  let sessionId = await sessionFor(env, k, userId);
  let r;
  try {
    r = await k.sessions.send(sessionId, content, { wait: WAIT_SECONDS, ...(env.KHUMLY_MODEL ? { model: env.KHUMLY_MODEL } : {}) });
  } catch (e) {
    if (e instanceof KhumlyError && e.code === "not_found") {
      // The session was deleted on khumly.com: start a new one.
      await env.SESSIONS.delete(`s:${userId}`);
      sessionId = await sessionFor(env, k, userId);
      r = await k.sessions.send(sessionId, content, { wait: WAIT_SECONDS });
    } else if (e instanceof KhumlyError && e.code === "timeout") {
      await env.SESSIONS.put(`p:${userId}`, JSON.stringify({ userId, sessionId, after: await currentTurnStart(k, sessionId), since: Date.now() } satisfies Pending), { expirationTtl: PENDING_TTL });
      await reply(env, ev.replyToken, ["Working on it. I will send the answer as soon as it is ready."]);
      return;
    } else {
      await reply(env, ev.replyToken, ["Sorry, something went wrong. Please try again."]);
      throw e;
    }
  }
  const answer = r.state === "done" && r.outputText ? r.outputText : `Sorry, that did not work${r.error ? ` (${r.error})` : ""}`;
  await reply(env, ev.replyToken, chunks(answer));
}

async function sessionFor(env: Env, k: Khumly, userId: string): Promise<string> {
  const key = `s:${userId}`;
  const known = await env.SESSIONS.get(key);
  if (known) return known;
  const s = await k.sessions.create({ title: `LINE ${userId.slice(-6)}`, ...(env.KHUMLY_MODEL ? { model: env.KHUMLY_MODEL } : {}) });
  await env.SESSIONS.put(key, s.id, { expirationTtl: SESSION_TTL });
  return s.id;
}

/** The seq just before the running turn started: the follow-up looks for that turn's end. */
async function currentTurnStart(k: Khumly, sessionId: string): Promise<number> {
  const s = await k.sessions.get(sessionId);
  const after = Math.max(-1, s.revision - 300);
  const { events } = await k.sessions.events(sessionId, after >= 0 ? { after, limit: 300 } : { limit: 300 });
  // The last turn/start, unless that turn already ended (then ours has not started yet).
  let start = -1;
  for (let i = 0; i < events.length; i++) {
    if (events[i].kind === "turn/start") start = i;
    if (events[i].kind === "turn/end" && start >= 0) start = -1;
  }
  if (start >= 0) return events[start].seq - 1;
  return events.length ? events[events.length - 1].seq : Math.max(0, s.revision - 1);
}

/** The finished turn's final assistant text, or null while it still runs. */
function finishedAnswer(events: Event[]): string | null {
  let answer = "";
  for (const e of events) {
    if (e.kind === "assistant/message") {
      const content = (e.body?.data as { message?: { content?: Array<{ type: string; text?: string }> } })?.message?.content ?? [];
      const text = content.filter((b) => b.type === "text").map((b) => b.text ?? "").join("");
      if (text.trim()) answer = text;
    }
    if (e.kind === "turn/end") return answer || "Done.";
  }
  return null;
}

async function followUps(env: Env): Promise<void> {
  const k = khumly(env);
  const list = await env.SESSIONS.list({ prefix: "p:" });
  for (const { name } of list.keys) {
    const raw = await env.SESSIONS.get(name);
    if (!raw) continue;
    const p = JSON.parse(raw) as Pending;
    try {
      const { events } = await k.sessions.events(p.sessionId, { after: p.after, limit: 1000 });
      const answer = finishedAnswer(events);
      if (answer === null) continue;
      await push(env, p.userId, chunks(answer));
      await env.SESSIONS.delete(name);
    } catch (e) {
      console.error("follow-up failed:", e instanceof KhumlyError ? `${e.status} ${e.code}` : String(e));
    }
  }
}

// ───────────────────────────── LINE Messaging API ─────────────────────────────

async function validSignature(body: string, signature: string | null, secret: string): Promise<boolean> {
  if (!signature || !secret) return false;
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(body)));
  const expected = btoa(String.fromCharCode(...mac));
  return timingSafeEqual(expected, signature);
}

function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/** LINE allows 5 messages of 5,000 characters per reply. */
function chunks(text: string): string[] {
  const out: string[] = [];
  let rest = text;
  while (rest.length && out.length < 5) {
    out.push(rest.slice(0, 4900));
    rest = rest.slice(4900);
  }
  return out.length ? out : ["…"];
}

async function line(env: Env, path: string, body: unknown): Promise<void> {
  const res = await fetch(`https://api.line.me/v2/bot/${path}`, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${env.LINE_CHANNEL_ACCESS_TOKEN}` },
    body: JSON.stringify(body),
  });
  if (!res.ok) console.error(`LINE ${path} ${res.status}: ${(await res.text()).slice(0, 200)}`);
}

const reply = (env: Env, replyToken: string, texts: string[]) =>
  line(env, "message/reply", { replyToken, messages: texts.map((text) => ({ type: "text", text })) });

const push = (env: Env, to: string, texts: string[]) => line(env, "message/push", { to, messages: texts.map((text) => ({ type: "text", text })) });

/** The "typing…" animation in the user's chat while the agent works (1:1 chats only). */
const loading = (env: Env, chatId: string) => line(env, "chat/loading/start", { chatId, loadingSeconds: 30 });
