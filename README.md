# Never Heard

For small site owners: learn what your agent could not answer, with the visitor's yes and no transcripts.

On the open agentic web the agent runs in the visitor's browser, so the owner sees nothing. Never Heard is one file, `site/never-heard.js`, that a conforming site adds next to the reference runtime.

## What runs today

- Page code, not the model, spots a miss. Two kinds: the agent said it did not know, or half or more of the question's subject words appear nowhere in the site's published network and page text.
- Once per visit a card lists the topic lines. The visitor can remove any line or say no.
- "Review and send" hands the lines to the runtime as a site action marked irreversible. The runtime's own dialog shows the destination and the exact lines. Nothing is sent before the visitor confirms there.
- The site's function keeps a topic, a kind and a week from each line. Any line not in the card's exact form is refused.
- The owner's list counts misses by week. With the owner's token, a one-line answer goes into the published network and the next visitor's agent gets it.
- A public ledger page shows every stored row.

## What a stranger cannot do

- Add a shared answer. `/api/answer` needs the `OWNER_TOKEN` header. With no token set on the server, it refuses everyone. On the demo page, an answer typed without the token stays in that tab's memory. It is not sent, and this tab's agent is the only one that gets it.
- Flood the report address. One address gets 10 posts at once, then one every 6 seconds, then a 429. The counter lives in one function instance's memory, so it slows a flood. It is not a shared counter.
- Put free text in the ledger. A stored topic is at most three words of letters and hyphens. Digits are refused.

## What stays out of a topic

Any word with a digit, any email or web address, the words after "my name is" or "call me", and any capital-letter word that does not start a sentence and is not in the site's own text. Limits: a name typed in small letters with no cue, a name that starts a sentence, and a question typed all in capitals are not caught. The card shows every line before anything is sent, each line has a Remove button, and the runtime's dialog shows the same lines again. The request carries no cookies and no referrer.

When the agent admits it does not know and every subject word was private, the line is "Topic: other."

## When the model cannot answer

The status line says so in one sentence: no key, or the model did not reply. No card appears, because a failed run is not a miss.

## Not connected yet

- Supabase. Without its keys the dev server keeps rows in memory and every page says so. On Vercel without keys nothing is stored.
- A model key. The demo page asks the visitor for their own key. Site-paid questions are not built, and the page does not offer them.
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
