# khumly-line-oa-starter

**A LINE Official Account answered by your own Khumly AI agent: one conversation per customer, text and photos, slow
answers pushed when they are ready.**

[Docs](https://agent.khumly.com/docs) · [API reference](https://agent.khumly.com/docs/api) ·
[This example on the docs site](https://agent.khumly.com/docs/examples/line-oa-bridge) ·
[More examples](https://github.com/khumly/khumly-examples)

## Install

```sh
git clone https://github.com/khumly/khumly-line-oa-starter.git
cd khumly-line-oa-starter
npm install
```

`npm install` fetches the Khumly SDK from Khumly's own package host, which works today:

```sh
npm install https://agent.khumly.com/sdk/khumly-agent-latest.tgz
```

Coming to npm: `npm install @khumly/agent`. When it is there you can change the dependency in `package.json` to
`"@khumly/agent": "^0.1.0"`; the code stays the same.

## Quick start

1. Create a key at **my.khumly.com → "API and SDK"** with the scopes `chat` and `files`.
2. Create a LINE Messaging API channel and copy its channel secret and a long-lived channel access token.
3. Store the three secrets and deploy (you need a free account for `wrangler`, the edge worker CLI):

```sh
npx wrangler kv namespace create SESSIONS      # paste the id into wrangler.toml
npx wrangler secret put KHUMLY_API_KEY
npx wrangler secret put LINE_CHANNEL_SECRET
npx wrangler secret put LINE_CHANNEL_ACCESS_TOKEN
npx wrangler deploy
```

4. Paste the URL that `wrangler deploy` printed into the LINE console as the webhook URL, press **Verify**, and send
   your OA a message.

`npm run typecheck` checks the code without deploying. The full walkthrough follows.

## What it does

A small edge worker (Workers runtime, deployed with `wrangler`) that receives the LINE Messaging API webhook and answers with your Khumly agent.

- **Signature checked** (`X-Line-Signature`, HMAC-SHA256 of the body with the channel secret) before anything else.
- **One Khumly session per LINE user**, kept in KV for 30 days, so the agent remembers the conversation. Typing
  `start over` or `/new` starts over.
- **Text and photos.** A photo is fetched from LINE, uploaded to Khumly and sent as an image block, so customers can
  send a receipt, a product or a price list.
- **Fast and slow answers.** The Worker answers LINE at once and waits up to 25 s for the agent, then replies with the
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

## License

MIT, see [LICENSE](LICENSE). Keys never belong in this repository: they live in `wrangler secret`.
