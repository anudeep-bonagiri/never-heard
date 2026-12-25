# Never Heard

For small site owners: learn what your agent could not answer, with the visitor's yes and no transcripts.

On the open agentic web the agent runs in the visitor's browser, so the owner sees nothing. Never Heard is one file, `site/never-heard.js`, that a conforming site adds next to the reference runtime.

## What runs today

- Page code, not the model, spots a miss. Two kinds: the agent said it did not know, or half or more of the question's subject words appear nowhere in the site's published network and page text.
- Once per visit a card lists the topic lines. The visitor can remove any line or say no.
- "Review and send" hands the lines to the runtime as a site action marked irreversible. The runtime's own dialog shows the destination and the exact lines. Nothing is sent before the visitor confirms there.
- A topic is one name from a list in `site/never-heard.js` (`TOPICS`), such as parking or gluten-free. A subject the list does not name is counted as "other".
- The site's function keeps a topic, a kind and a week from each line. Any line not in the card's exact form is refused.
- The owner's list counts reports by week. It counts reports, not people: the site keeps nothing that tells two visitors apart. With the owner's token, a one-line answer goes into the published network and the next visitor's agent gets it.
- A public ledger page shows every stored row.

## What a stranger cannot do

- Add a shared answer. `/api/answer` needs the `OWNER_TOKEN` header. With no token set on the server, it refuses everyone. On the demo page, an answer typed without the token stays in that tab's memory. It is not sent, and this tab's agent is the only one that gets it.
- Flood the report address. One address gets 10 posts at once, then one every 6 seconds, then a 429. The counter lives in one function instance's memory, so it slows a flood. It is not a shared counter.
- Put their own words in the ledger or the owner's list. The function stores a topic only if it is a name in `TOPICS`. Anything else is stored as "other". A topic is stored once per post.

What a stranger can still do: post a listed topic or "other" by hand, within the rate limit. That raises a count. It adds no words.

## What stays out of a topic

Everything except a name from the topic list. The card and the function read the same list, so a name, a number or an address in a question has no way into a line. "Is Tomasz Wieczorek there?" gives "Topic: other."

Cost: a miss on a subject the list does not name tells the owner that something was missed, not what. An owner adds a subject with one line in `TOPICS`.

Before the list is used, page code also leaves likely names, digits, emails and web addresses out of the word check, so a name alone does not make an answer look like a miss. The card shows every line before anything is sent, each line has a Remove button, and the runtime's dialog shows the same lines again. The request carries no cookies and no referrer.

## When the model cannot answer

The status line says so in one sentence: no key, the model did not reply, or the reply was empty. No card appears, because a failed run is not a miss.

## Known gaps in the miss check

Found on 2026-12-25 by running `detectMiss` against `site/network.base.json`. Not fixed yet.

- "I don’t know." with a curly apostrophe is not read as "did not know". The straight apostrophe is.
- The network file lists "Do you have parking?" as a sample question. So "parking" counts as a published word, and an invented answer about parking is not flagged on the demo shop.

## Not connected yet

- Supabase. Without its keys the dev server keeps rows in memory and every page says so. On Vercel without keys nothing is stored.
- A model key. The demo page asks the visitor for their own key. Site-paid questions are not built, and the page does not offer them.
- No real model answer has been run through the miss check yet. See docs/PROOF.md for what has been run.
- The site is not deployed.

## Run it

Needs Node 22 or newer, git and Google Chrome. No npm packages, no keys, no install step.

```shell
npm run spike -- --no-key   # clones the organisers' repo, proves the runtime behaviour
npm test                    # core logic and API tests
npm run e2e                 # the demo screen in headless Chrome
npm run dev                 # http://127.0.0.1:5173/
```

- `npm run spike` needs the internet once. It clones https://github.com/cognizant-ai-labs/agentic-web into `spike/vendor/`.
- Chrome is looked for at the macOS path. Anywhere else, set `CHROME_PATH` to your Chrome or Chromium binary.
- `npm run dev` uses port 5173. Set `PORT` for another one. With no Supabase keys it keeps rows in memory, and the page says so.
- `npm run spike` and `npm run e2e` drive the page with test answers, not a real model. A real answer needs your own model key in the page's key box.

## Add it to your site

```js
import { attach } from "./never-heard.js";
const booted = await boot("#agent-app", { originUrl });   // the reference runtime
attach(booted, { endpoint: "/api/report", pageText: () => document.body.innerText });
```

The endpoint must be on your own origin. `api/report.js` and `supabase/schema.sql` are the server side.

## Credits

`site/runtime/` is the reference browser runtime from https://github.com/cognizant-ai-labs/agentic-web, unchanged, under its Apache 2.0 licence. The sample shop facts come from that repo's Little Oven Pizza example. It is not a real business.

## Licence

Apache License, Version 2.0. The full text is in `LICENSE`, and `NOTICE` names what comes from the organisers' repo.
