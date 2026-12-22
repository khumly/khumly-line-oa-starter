# Khumly LINE OA starter: an AI agent for your LINE Official Account

[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

**khumly-line-oa-starter connects a LINE Official Account to your own Khumly AI agent, so the agent answers your
customers in LINE.** It is a small edge worker (Workers runtime, deployed with `wrangler`) that checks LINE's webhook
signature, keeps one conversation per customer, reads the photos customers send, and pushes slow answers when they are
ready.

TypeScript · [`@khumly/agent`](https://github.com/khumly/khumly-js) SDK · LINE Messaging API · MIT licence

[This example on the docs site](https://agent.khumly.com/docs/examples/line-oa-bridge) ·
[Guide: a LINE OA AI agent with memory](https://agent.khumly.com/docs/guides/line-oa-ai-agent-memory) ·
[API reference](https://agent.khumly.com/docs/api) · [More examples](https://github.com/khumly/khumly-examples)

## Install

```sh
git clone https://github.com/khumly/khumly-line-oa-starter.git && cd khumly-line-oa-starter && npm install
```

`npm install` also fetches the Khumly SDK (`@khumly/agent`) from npm.

## Quickstart

1. Create a key at [my.khumly.com/developers](https://my.khumly.com/developers) ("API and SDK") with the scopes `chat`
   and `files`.
2. Create a LINE Messaging API channel and copy its channel secret and a long-lived channel access token.
3. Store the three secrets and deploy (a free account for `wrangler`, the edge worker CLI, is enough to start):

```sh
npx wrangler kv namespace create SESSIONS      # paste the id into wrangler.toml
npx wrangler secret put KHUMLY_API_KEY
npx wrangler secret put LINE_CHANNEL_SECRET
npx wrangler secret put LINE_CHANNEL_ACCESS_TOKEN
npx wrangler deploy
```

4. Paste the URL that `wrangler deploy` printed into the LINE console as the webhook URL, press **Verify**, and send
   your OA a message.

`npm run typecheck` checks the code without deploying.

## What you get

| Feature | How |
|---|---|
| Verified webhooks | `X-Line-Signature` (HMAC-SHA256 of the body with the channel secret) is checked before anything else |
| Memory per customer | One Khumly session per LINE user, kept for 30 days; `start over` or `/new` starts over |
| Photos | A photo is fetched from LINE, uploaded to Khumly and sent to the agent as an image |
| Fast and slow answers | Waits up to 25 s and replies with the reply token; a longer task gets "Working on it…" and a one-minute cron pushes the answer when it is ready |
| Approvals | The agent asks before actions with consequences; you answer on khumly.com/ai or through the API |
| Keys | In `wrangler secret`, never in the code |

## REST API, SDK, MCP connector or remote MCP URL: which one?

| You want to | Use | Where | Status today |
|---|---|---|---|
| Call your agent from any language, a low-code tool or `curl` | **REST API** (Agent API v1) | `https://agent.khumly.com/v1`, described by [OpenAPI 3.1](https://agent.khumly.com/v1/openapi.json) | Live; needs an API key |
| Call your agent from Python or TypeScript, with retries, streaming and types | **SDK** | [`khumly`](https://github.com/khumly/khumly-python) on PyPI, [`@khumly/agent`](https://github.com/khumly/khumly-js) on npm | Live; needs an API key |
| Let an AI app that supports remote MCP servers (Claude, ChatGPT, Cursor, VS Code, Claude Code) search Khumly | **Remote MCP URL** | `https://mcp.khumly.com/mcp` (Streamable HTTP) | Live for the public, read-only tools; no key |
| Connect an MCP client that only runs local (stdio) servers | **MCP connector** | [`@khumly/mcp`](https://github.com/khumly/khumly-mcp) | Ready in its repository; not on npm yet |
| Give an MCP client your own assistant's tools (Flows, the studios, plugin search) | Remote MCP URL or the connector, with an API key that has the `mcp` scope | as above | Being rolled out: until it reaches your account, the server answers with the public tools only |

The REST API also has endpoints the SDKs do not wrap yet, such as Book Studio (`/v1/books`) and Audio Studio
(`/v1/audio`): see the [API reference](https://agent.khumly.com/docs/api).

## What it does

A small edge worker (Workers runtime, deployed with `wrangler`) that receives the LINE Messaging API webhook and answers with your Khumly agent.

- **Signature checked** (`X-Line-Signature`, HMAC-SHA256 of the body with the channel secret) before anything else.
- **One Khumly session per LINE user**, kept in KV for 30 days, so the agent remembers the conversation. Typing
  `start over` or `/new` starts over.
- **Text and photos.** A photo is fetched from LINE, uploaded to Khumly and sent as an image block, so customers can
  send a receipt, a product or a price list.
- **Fast and slow answers.** The worker answers LINE at once and waits up to 25 s for the agent, then replies with the
  reply token (free). A longer task gets "Working on it…", and a one-minute cron pushes the answer when the turn
  ends. LINE's typing animation shows while it works.
- Redelivered webhook events are handled once.

## Setup

1. **LINE Developers console**: create a Messaging API channel for your OA. Copy the **Channel secret** and issue a
   **Channel access token (long-lived)**. In the OA manager turn off auto-reply messages and turn webhooks on.
2. **Khumly**: create a key at **my.khumly.com → "API and SDK"** with scopes `chat` and `files` (files for photos).
3. **Deploy**:

```sh
npm install
npx wrangler kv namespace create SESSIONS        # paste the id into wrangler.toml
npx wrangler secret put KHUMLY_API_KEY
npx wrangler secret put LINE_CHANNEL_SECRET
npx wrangler secret put LINE_CHANNEL_ACCESS_TOKEN
npx wrangler deploy
```

4. In the LINE console set the **Webhook URL** to the URL that `wrangler deploy` printed (with a trailing `/`) and press
   **Verify**.

## Notes

- Tell the agent how to behave with your shop's facts in its instructions on khumly.com (or start each session with
  a system-style first message): opening hours, prices, delivery areas, what it must never promise.
- Push messages count against your LINE plan's monthly quota; replies do not. Most answers arrive in time for a reply.
- Every answer spends the Khumly account's credits, as on khumly.com/ai.
- The agent may ask for approval before some actions; those questions wait at `GET /v1/approvals` (answer them on
  khumly.com/ai or through the API).

## FAQ

### What is Khumly?

Khumly is an AI platform where people get real work done with their own AI agent, Khumly Agent, and sell and earn on
the Khumly marketplace. Developers connect to it in three ways: the Agent API (REST), the official SDKs for Python and
TypeScript, and Khumly's Model Context Protocol (MCP) server. Khumly is built by a Southeast Asian team, open first in
Singapore and Malaysia.

### Does the agent remember each customer?

Yes. Each LINE user gets their own Khumly session, kept for 30 days, so the agent sees the whole conversation. The
customer can type `start over` or `/new` to begin again.

### Can customers send photos?

Yes: a receipt, a product or a price list. The worker downloads the photo from LINE, uploads it to Khumly and sends it
to the agent as an image block (this is why the key needs the `files` scope).

### Does it cost anything on the LINE side?

Replies do not count against your LINE plan; push messages do. Most answers arrive in time for a reply; only slow
tasks are pushed.

### Is it free?

Yes, to start. The SDKs, the MCP connector and the examples are free and open source (MIT). The public tools of
Khumly's MCP server need no account and no key. New Khumly accounts get starter credits, so you can try the Agent API
without paying; after that, your agent's work is paid with credits.

### What does it cost?

The API itself costs nothing extra in v1. What your agent does is charged to your Khumly credits, exactly as on
khumly.com/ai. After the starter credits, pay as you go with top-up credits that never expire, or choose a monthly or
yearly plan. Each of the assistant's tools says how it is paid: `free` (never uses credits), `metered` (steps that use
AI or media spend credits as they run) or `estimate_first` (you get the price first, and paid work starts only with
the price you accepted). Current prices, in your currency: [khumly.com/pricing](https://khumly.com/pricing). How
pay-as-you-go credits work for the API:
[agent.khumly.com/docs/guides/pay-as-you-go-agent-api](https://agent.khumly.com/docs/guides/pay-as-you-go-agent-api).

### Do I need an API key, and where do I get one?

For the Agent API and the SDKs, yes. Open [my.khumly.com/developers](https://my.khumly.com/developers) ("API and
SDK"), create a key, choose its scopes and copy it: it is shown once. The public MCP tools need no key. A key acts as
**you** and spends **your** credits: keep it on a server (never in a web page, a phone app or a repository), give it
only the scopes it needs, and revoke it there if it leaks. A revoked key stops working within a minute.

### How is the Khumly Agent API different from a model API?

A model API returns text. The Agent API runs your whole Khumly agent for every message: it can read the images you
send, use its tools and plugins, write files to its workspace, and ask for approval before risky actions. You send the
task; the agent does the work and gives you the result. It is the same agent, with the same sessions, files and
credits, as on [khumly.com/ai](https://khumly.com/ai).

### Is Khumly open source?

The client code is: the SDKs, the MCP connector and the examples are MIT-licensed. The Khumly service, the Agent API,
the MCP server, the plugin library index, the models and the brand are not open source; you use them under
[Khumly's terms](https://khumly.com/terms). See [NOTICE.md](NOTICE.md) and [TRADEMARKS.md](TRADEMARKS.md).

## Links

- Khumly for developers: [khumly.com/developers](https://khumly.com/developers)
- Docs: [agent.khumly.com/docs](https://agent.khumly.com/docs) · API reference:
  [agent.khumly.com/docs/api](https://agent.khumly.com/docs/api)
- OpenAPI 3.1: [agent.khumly.com/v1/openapi.json](https://agent.khumly.com/v1/openapi.json)
- MCP server: `https://mcp.khumly.com/mcp` · Server Card:
  [mcp.khumly.com/mcp/server-card](https://mcp.khumly.com/mcp/server-card)
- API keys: [my.khumly.com/developers](https://my.khumly.com/developers) · Pricing:
  [khumly.com/pricing](https://khumly.com/pricing) · Help: [khumly.com/help](https://khumly.com/help)
- Repositories: [khumly-python](https://github.com/khumly/khumly-python) ·
  [khumly-js](https://github.com/khumly/khumly-js) · [khumly-mcp](https://github.com/khumly/khumly-mcp) ·
  [khumly-examples](https://github.com/khumly/khumly-examples)
- For language models: [llms.txt](llms.txt) (this repository) and
  [agent.khumly.com/llms.txt](https://agent.khumly.com/llms.txt)

## License, trademarks and security

The code in this repository is open source under the [MIT licence](LICENSE). The Khumly service, the Agent API, the
MCP server, the plugin library index, the models and the brand are not: see [NOTICE.md](NOTICE.md) and
[TRADEMARKS.md](TRADEMARKS.md). Found a security problem? Please report it privately: [SECURITY.md](SECURITY.md).

Khumly is built by a Southeast Asian team, open first in Singapore and Malaysia.

## Other languages

### ภาษาไทย

ตัวอย่างนี้ต่อบัญชี LINE Official Account เข้ากับ AI agent ของคุณบน Khumly ให้ agent ตอบลูกค้าใน LINE ได้เอง จำบทสนทนาแยกตามลูกค้าแต่ละคน และอ่านรูปที่ลูกค้าส่งมาได้

- ติดตั้ง: `git clone` repo นี้ แล้ว `npm install` ใส่คีย์ Khumly (สิทธิ์ `chat` และ `files`) กับคีย์ของ LINE ด้วย `wrangler secret` แล้ว `npx wrangler deploy`
- คำตอบแต่ละครั้งหักเครดิตของบัญชี Khumly เหมือนใช้บน khumly.com/ai คู่มือ: [agent.khumly.com/docs/th/examples/line-oa-bridge](https://agent.khumly.com/docs/th/examples/line-oa-bridge)

### Bahasa Melayu

Contoh ini menyambungkan Akaun Rasmi LINE (LINE Official Account) kepada ejen AI Khumly anda, supaya ejen itu menjawab pelanggan dalam LINE, mengingati perbualan setiap pelanggan dan membaca foto yang dihantar.

- Pasang: `git clone` repositori ini, `npm install`, simpan kunci Khumly (skop `chat` dan `files`) dan kunci LINE dengan `wrangler secret`, kemudian `npx wrangler deploy`.
- Setiap jawapan menggunakan kredit akaun Khumly anda. Dokumentasi: [agent.khumly.com/docs/examples/line-oa-bridge](https://agent.khumly.com/docs/examples/line-oa-bridge)

### Bahasa Indonesia

Contoh ini menghubungkan LINE Official Account ke agen AI Khumly Anda, sehingga agen menjawab pelanggan di LINE, mengingat percakapan setiap pelanggan, dan membaca foto yang dikirim.

- Instal: `git clone` repositori ini, `npm install`, simpan kunci Khumly (scope `chat` dan `files`) dan kunci LINE dengan `wrangler secret`, lalu `npx wrangler deploy`.
- Setiap jawaban memakai kredit akun Khumly Anda. Dokumentasi: [agent.khumly.com/docs/examples/line-oa-bridge](https://agent.khumly.com/docs/examples/line-oa-bridge)

### Tiếng Việt

Ví dụ này kết nối LINE Official Account với AI agent Khumly của bạn, để agent trả lời khách hàng trên LINE, nhớ cuộc trò chuyện của từng khách và đọc ảnh khách gửi.

- Cài đặt: `git clone` kho này, `npm install`, lưu khóa Khumly (quyền `chat` và `files`) và khóa LINE bằng `wrangler secret`, rồi `npx wrangler deploy`.
- Mỗi câu trả lời dùng tín dụng của tài khoản Khumly. Tài liệu: [agent.khumly.com/docs/examples/line-oa-bridge](https://agent.khumly.com/docs/examples/line-oa-bridge)

### 简体中文

本示例把 LINE 官方账号（LINE Official Account）连接到你自己的 Khumly AI 智能体：智能体在 LINE 中回复顾客，按顾客分别记住对话，并能读取顾客发送的图片。

- 安装：`git clone` 本仓库，`npm install`，用 `wrangler secret` 保存 Khumly 密钥（`chat` 和 `files` 权限）和 LINE 密钥，然后 `npx wrangler deploy`。
- 每次回复使用 Khumly 账户的积分。文档：[agent.khumly.com/docs/examples/line-oa-bridge](https://agent.khumly.com/docs/examples/line-oa-bridge)
