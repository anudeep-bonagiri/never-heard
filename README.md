# Never Heard

For small site owners: learn what your agent could not answer, only when the visitor says yes, and without the chat.

On the open agentic web the agent runs in the visitor's browser, so the owner sees nothing. Never Heard is one file, [`site/never-heard.js`](site/never-heard.js), that a conforming site adds next to the reference runtime, with a small route and a table on the site's own server.

![The sample shop's shelf. Every jar is a fact the agent knows. One bare spot is tagged "parking", the topic it could not answer.](docs/media/bare-spot.png)

Try it: https://anudeepb.tech/hackathon/open-agentic-web

## Where the spec does the work

| Part of the spec | What it does here | File |
|---|---|---|
| Site action marked irreversible | The runtime shows the address and the exact lines, and nothing is sent before Confirm | [`site/never-heard.js`](site/never-heard.js), `attach` |
| Grounded site action | The agent reads the shop's facts from `get_shop_facts` | [`site/site-actions.js`](site/site-actions.js) |
| Trace events of the reference runtime | Page code reads each question and answer, and spots a miss without the model | [`site/never-heard.js`](site/never-heard.js), `detectMisses` |
| Published network file | Built on each request, so an owner's line reaches the next visitor's agent | [`api/network.js`](api/network.js) |
| Publisher-funded router | A visitor with no key can ask. The key stays on the server | [`api/ask/chat/completions.js`](api/ask/chat/completions.js) |

## What runs today

- The shop's agent reads its facts from one site action, `get_shop_facts` (`site/site-actions.js`). The page shows the same facts, and the miss check reads the same words.
- Page code, not the model, spots a miss, by three rules in `detectMisses`:
  1. The agent said it did not know.
  2. It answered, and the question names a listed topic, a detail or an allergen the shop published nothing about. "Delivery is free" does not say how long delivery takes.
  3. It answered, half or more of the question's subject words appear nowhere in the shop's facts, and most of the answer's words do not either.
- The agents are told never to call food safe for an allergy. An allergen the facts do not name is always a miss, however sure the answer sounds.
- A visitor needs no key once the site has one (`GEMINI_API_KEY` on the server). The site pays: the runtime calls `/api/ask` on the site's own origin, and that function adds the site's key and asks Gemini (`gemini-3.5-flash-lite`, Google's OpenAI-style address). A visitor's own key goes to Otari from the browser and never to `/api/ask`.
- The organisers' full page check (`conformance/check_site.mjs --local-site`) prints `Result: PASS`. That includes N10 and P3 (an agent calls `get_shop_facts`) and P4 (the runtime asks before `never_heard_report`, which is marked irreversible).
- A card lists the topic lines, at most 8. The visitor can remove any line or say no. After a yes or a no, the page does not ask again until it is reloaded.
- "Review and send" hands the lines to the runtime as a site action marked irreversible. The runtime's own dialog shows the destination and the exact lines. Nothing is sent before the visitor confirms there. Cancel, or a failed send, leaves the lines on the card.
- A topic is one name from a list in `site/never-heard.js` (`TOPICS`), such as parking or gluten-free. A subject the list does not name is counted as "other".
- The site's function keeps a topic, a kind and a week from each line. Any line not in the card's exact form is refused.
- The owner's list counts reports by week. It counts reports, not people: the site keeps nothing that tells two visitors apart. With the owner's token, a one-line answer goes into the published network and the next visitor's agent gets it. A new line for the same topic replaces the old one, and Remove takes it down. The ledger keeps a row for each change.
- A public ledger page shows the stored rows, up to the newest 20,000.

## What a stranger cannot do

- Add a shared answer. `/api/answer` needs the `OWNER_TOKEN` header. With no token set on the server, it refuses everyone. On the demo page, an answer typed without the token stays in that tab's memory. It is not sent, and this tab's agent is the only one that gets it.
- Spend the site's key freely. `/api/ask` answers only requests that start with this site's own agent instructions, picks the model itself, caps a reply at 400 tokens and a request at 60 KB, and allows 40 model calls per address, then one every 15 seconds, and 2,000 a day in all. The day's count is one row in Supabase, shared by every copy of the function. If Supabase does not answer, each copy counts for itself. It keeps and logs no request or reply. Someone can copy the instructions, so the hard stop is the spending limit on the key.
- Flood the report address. One address gets 10 lines at once, then one every 6 seconds. Over that it gets a 429. The counter lives in one function instance's memory, so it slows a flood. It is not a shared counter.
- Put their own words in the ledger or the owner's list. The function stores a topic only if it is a name in `TOPICS`. Anything else is stored as "other". A topic is stored once per post.

What a stranger can still do: post a listed topic or "other" by hand, within the rate limit. That raises a count. It adds no words.

## What stays out of a topic

Everything except a name from the topic list. The card and the function read the same list, so a name, a number or an address in a question has no way into a line. "Is Tomasz Wieczorek there?" gives "Topic: other."

Cost: a miss on a subject the list does not name tells the owner that something was missed, not what. An owner adds a subject with one line in `TOPICS`.

Before the list is used, page code also leaves likely names, digits, emails and web addresses out of the word check, so a name alone does not make an answer look like a miss. The card shows every line before anything is sent, each line has a Remove button, and the runtime's dialog shows the same lines again. The request carries no cookies and no referrer.

## When the model cannot answer

The status line says so in one sentence: no key on this copy of the site, too many questions, the model did not reply, or the reply was empty. No card appears, because a failed run is not a miss.

## How well it works

`npm run score` asks 40 questions through the real page on the real model, each in a fresh visit. People wrote them. I chose the subjects, and a fixed rule in each script picked the questions:

- **Subjects the shop never mentions**, 20 questions people asked about restaurants (DSTC9 Track 1, `scripts/draw-questions.mjs`).
- **Details of what it does publish**, 20 questions people asked while ordering pizza (Taskmaster-1, `scripts/draw-details.mjs`), such as "How long until my order is ready?". The rules in `never-heard.js` were committed before this set was drawn, and the set was committed before its first score.

![Twenty questions a sample shop's agent could not answer, each tagged with its topic. Without Never Heard the owner hears about 0. With it, all 20 can reach the owner.](docs/media/zero-to-twenty.png)

In each set the shop's facts answer 10 and do not answer 10. One run each, on 2026-12-26, on `gemini-3.5-flash-lite`. Every answer is in `docs/score.json`, `docs/score-details.json` and `docs/score-loose.json`.

| | Gaps caught | False alarms |
|---|---|---|
| **The shop's agent, told to say "I do not know"** | | |
| Never Heard | 20 of 20 | 3 of 20 |
| Trust the agent's own words | 20 of 20 | 3 of 20 |
| **The same agent, never told to** (`npm run score -- --loose`) | | |
| Never Heard | 19 of 20 | 0 of 20 |
| Trust the agent's own words | 18 of 20 | 0 of 20 |

- In the first run the two rows tie, because the agent says "I do not know" on every gap. In the three false alarms the agent said it too: it did not know how big "a large" is on a menu where every pizza is 12 inches, and it was unsure about gluten in the other pizzas.
- In the loose run the page check caught one more gap than the agent's own words: "We currently do not offer any pizza specials", which the shop never said. It missed one of the same kind, about cinnamon bread sticks.
- That table shows the second loose run. The first one said 18 to 13 (commit `0600862`). "The agent's own words" are read by the refusal pattern `ADMITS`, and it could not read "I do not have information about". That made the rival look worse than it is. With the pattern fixed, the first run's answers count 19 to 17.
- So on questions like these, trusting a careful agent does nearly as well. The page check is for the answers an agent makes up, such as the pizza specials above, and for allergens the shop does not name.
- Without Never Heard the owner learns of 0 of the 20. With it, of all 20 when the visitor says yes: 16 under a listed topic and 4 as "other". A topic can be the wrong one: "How much is an order of wings?" came in as "orders".
- It is a small test on one sample shop. Nobody has measured how many visitors say yes.

## Known gaps in the miss check

- A made-up answer built mostly from the shop's own words, on a subject outside the topic list, is not flagged.
- A subject the facts name in other words can be flagged when the model gives a vague answer.
- An allergen word that is on the site for another reason counts as named. The sample shop is near Fish Quay, so "fish" is.

## Storage

Rows live in one Supabase table, `never_heard_rows` (`supabase/schema.sql`). A second table, `never_heard_calls`, holds a date and how many model calls the site paid for that day. Only the site's functions can write to them: the public key is refused by row-level security. A report fills three columns. The fourth, `line`, holds only an owner's answer, and the table refuses it on any other row. `checks/database.mjs` saw all of this on the real tables on 2026-12-26, with both keys: the day's count went up, the public key read `[]` and could not write, and its one test row was taken out again. The run is in `docs/PROOF.md`. `npm run dev` keeps rows in memory instead, so a test never writes to the public ledger. `STORE=supabase npm run dev` uses the table.

## Run it

Needs Node 22 or newer, git and Google Chrome. No keys, nothing to install from npm.

```shell
npm run spike -- --no-key   # clones the organisers' repo, proves the runtime behaviour
npm test                    # core logic and API tests
npm run e2e                 # the demo screen in headless Chrome
npm run dev                 # http://127.0.0.1:5173/
```

With your own Gemini key in `GEMINI_API_KEY`, `npm run dev` answers questions and `npm run score` runs the 40 questions again in about a minute.

- `npm run spike -- --no-key` needs the internet once. It clones https://github.com/cognizant-ai-labs/agentic-web into `spike/vendor/`.
- Chrome is looked for at the macOS path. Anywhere else, set `CHROME_PATH` to your Chrome or Chromium binary.
- `npm run dev` uses port 5173. Set `PORT` for another one. It reads `.env.local` if there is one.
- The seven edge trials in `checks/` need Playwright, which is not in this repo: `npx playwright install chrome`, then `PLAYWRIGHT=<path to the playwright package> BASE_URL=http://localhost:5173/ node checks/edges.mjs`.
- `npm run spike -- --no-key` and `npm run e2e` drive the page with test answers, not a real model. With no key set, a question on the page gets one plain line that says so. You can also paste your own Otari key in the page's key box.

## Add it to your site

```js
import { attach } from "./never-heard.js";
const booted = await boot("#agent-app", { originUrl });   // the reference runtime
attach(booted, { endpoint: "/api/report", facts: () => JSON.stringify(yourFacts()) });
```

`facts` returns what your agent answers from. If the facts are on the page, pass `pageText: () => document.querySelector("main").innerText` instead. Pass every page your agent reads: a right answer from a page you left out is flagged by mistake. With neither, Never Heard reads only the published network file, without its sample questions. The endpoint must be on your own origin. `api/report.js` and `supabase/schema.sql` are the server side.

It also ran on a site it was not written for. `npm run harbor` copies the organisers' Harbor Tours example, adds this file and two lines to its `site.js` (the import and `attach` with `facts` that read its two pages), and asks two questions on Gemini. The run of 2026-12-26 is in `docs/PROOF.md`:

- "Which trips welcome dogs?" got a good answer and no card.
- "Is there wifi on the boat?" No file of that site mentions wifi, and the script checks that first. The agent said it had no information, and the card said "Topic: wifi. No answer found."
- The runtime's own dialog showed the address and that line, nothing was sent while it was open, and Confirm sent one report.

An earlier run asked about parking and passed only the home page. This README then said the agent had made up a car park. It had not: the car park is on that site's policies page, so the flag was the mistake. `npm test` now covers that case.

One limit of the run: the example expects a visitor's Otari key, so the script points its router at Gemini through a small test proxy. It needs `GEMINI_API_KEY` and the clone that `npm run spike -- --no-key` makes.

## Credits

`site/runtime/` is the reference browser runtime from https://github.com/cognizant-ai-labs/agentic-web, under its Apache 2.0 licence. The code is unchanged. One email address was taken out of a licence comment. The sample shop facts come from that repo's Little Oven Pizza example. It is not a real business.

The test questions come from DSTC9 Track 1 (Apache 2.0) and Taskmaster-1 (Google, CC BY 4.0). `NOTICE` has the full credit.

## Licence

Apache License, Version 2.0. The full text is in `LICENSE`, and `NOTICE` names what comes from the organisers' repo.
