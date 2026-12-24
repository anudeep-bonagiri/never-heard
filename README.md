# Never Heard

For small site owners: learn what your agent could not answer, with the visitor's yes and no transcripts.

On the open agentic web the agent runs in the visitor's browser, so the owner sees nothing. Never Heard is one file, `site/never-heard.js`, that a conforming site adds next to the reference runtime.

## What runs today

- Page code, not the model, spots a miss. Two kinds: the agent said it did not know, or half or more of the question's subject words appear nowhere in the site's published network and page text.
- Once per visit a card lists the topic lines. The visitor can remove any line or say no.
- "Review and send" hands the lines to the runtime as a site action marked irreversible. The runtime's own dialog shows the destination and the exact lines. Nothing is sent before the visitor confirms there.
- The site's function keeps a topic, a kind and a week from each line. Any line not in the card's exact form is refused.
- The owner's list counts misses by week. The owner adds a one-line answer and the network endpoint serves it at once.
- A public ledger page shows every stored row.

## Not connected yet

- Supabase. Without its keys the dev server keeps rows in memory and every page says so. On Vercel without keys nothing is stored.
- A model key. The demo page asks the visitor for their own key. Site-paid questions are not built.
- No real model answer has been run through the miss check yet. See docs/PROOF.md for what has been run.
- The site is not deployed.

## Run it

Needs Node 22 or newer and Google Chrome. No npm packages.

```shell
npm run spike -- --no-key   # clones the organisers' repo, proves the runtime behaviour
npm test                    # core logic and API tests
npm run e2e                 # the demo screen in headless Chrome
npm run dev                 # http://127.0.0.1:5173/
```

## Add it to your site

```js
import { attach } from "./never-heard.js";
const booted = await boot("#agent-app", { originUrl });   // the reference runtime
attach(booted, { endpoint: "/api/report", pageText: () => document.body.innerText });
```

The endpoint must be on your own origin. `api/report.js` and `supabase/schema.sql` are the server side.

## Credits

`site/runtime/` is the reference browser runtime from https://github.com/cognizant-ai-labs/agentic-web, unchanged, under its Apache 2.0 licence. The sample shop facts come from that repo's Little Oven Pizza example. It is not a real business.
