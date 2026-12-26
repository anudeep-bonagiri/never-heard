# Proof it runs live

Newest last. Each entry is a real run of the sponsor's tech in this project.
- `hack prove -- <command>` runs the command with .env.local loaded and records what it printed.
- `hack prove --saw "what you saw"` records a run only a person can do: a camera on your face, a phone, a device.

## 2026-12-23 22:32 PASS command: `npm run -s spike -- --no-key`
Commit: no commit yet
Exit 0 in 2 s
```
Organisers' repo at 287d599 2026-12-23. Conformance script present: true
PASS  Runtime boots on a blank page from a dynamic network endpoint
      network served 1 time(s) from /api/network, built per request. Boot took 145 ms.
PASS  Page script registers a site action marked irreversible
      runtime catalog: [["report_miss","irreversible"]]
PASS  Page code can read the loaded network text
      487 characters, contains the opening hours line: true
PASS  The runtime's own dialog shows the destination and both lines
      "Review actions report_miss — http://127.0.0.1:54443 (irreversible) Send these lines to this site's own address /never-heard-test. Nothing else is sent. { \"lines\": [ \"Topic: gluten-free. No answer found.\", \"Week: 2026-W52.\" ] } Confirm actionsCancel"
PASS  No request before the visitor answers
      POSTs received by the server while the dialog was open: 0
NOTE  Can the visitor remove single lines in the runtime dialog?
      No. Dialog controls: ["Confirm actions","Cancel"], inputs: 0. Line removal must live on the Never Heard card.
PASS  Cancel sends nothing
      runtime returned null; POSTs: 0
PASS  Confirm sends one request with exactly the lines shown
      POSTs: 1; body: {"lines":["Topic: gluten-free. No answer found.","Week: 2026-W52."]}; receipt status: succeeded
PASS  The runtime refuses a payload outside the schema
      error: Invalid arguments.lines[0].
PASS  With no key the runtime stops, and page code still sees the question
      runtime said: An AI provider key is required for api.otari.ai. Open ⚙ AI model settings, paste your key, then select Save and start. Your key stays in this browser and is sen
PASS  Trace events give page code the question and the answer text (MOCK MODEL: the runtime's built-in mock, event path only)
      question: "Do you have gluten-free options?"; answer event text: "(mock) I have no grounded tool output to summarize for this request."
PASS  Hosted Otari answers a fetch from the browser (CORS)
      GET https://api.otari.ai/api/v1/models from http://127.0.0.1:54443 -> 401 {"detail":"Missing Otari-Key, Authorization, or x-api-key header"}
NOTE  A real model answer reaches page code
      NOT RUN. OTARI_API_KEY is missing. Set it with `hack secret set OTARI_API_KEY`, then `hack secret env`, then `npm run spike`.
11 passed, 0 failed, 2 notes. Ran without a key on purpose: the real model step is not proven.
```

## 2026-12-23 22:37 PASS command: `npm run -s e2e`
Commit: 08a3e4d
Exit 0 in 3 s
```
status: The assistant needs an AI provider key before it can answer. Add it in AI model settings.
store : Supabase is not connected. Rows are kept in this dev server's memory and are lost when it stops. This is a test setup, not the live product.
card  : "The assistant could not help with this. Tell the owner?\n\nOnly the lines below go to http://127.0.0.1:54911/api/report. Your question and the reply stay in this browser. You will be asked once per visit.\n\nTopic: park. No answer found.\nRemove\nTopic: bring dog. Not in the site's published facts.\nRemove\nReview and sendNo, send nothing"
runtime dialog: "Review actions never_heard_report — http://127.0.0.1:54911 (irreversible) Send only these topic lines to this site's own address /api/report, so the owner can add the missing answer. No question text, no answer text and no visitor details are sent. It cannot be taken back once sent. { \"lines\": [ \"Topic: park. No answer found.\" ] } Confirm actionsCancel"
card after: "Sent 1 line. Thank you."
owner : "Week 2026-W52\n\npark: 1 visitor (said it did not know)\n\nAdd answer"
owner after answer: "Week 2026-W52\n\npark: 1 visitor (said it did not know)\n\nYour answer, live for the next question: Free parking behind the shop on Ropewalk.\n\nAdd answer"
ledger: "Supabase is not connected. Rows are kept in this dev server's memory and are lost when it stops. This is a test setup, not the live product. 2 rows.\n\nRow\tWeek\tKind\tTopic\tOwner's line\n1\t2026-W52\tno_answer\tpark\t\n2\t2026-W52\tanswer\tpark\tFree parking behind the shop on Ropewalk."
E2E PASS
```

## 2026-12-26 13:30 PASS command: `env BASE_URL=http://localhost:5871/ PLAYWRIGHT=playwright node checks/core.mjs`
Commit: eac1dc7
Exit 0 in 14 s
```
PASS check_site.mjs Result PASS, N10 grounded PASS, P3 agents call it PASS, P4 asks before irreversible PASS. Real model, 2 requests, called get_shop_facts, and page code showed "Topic: parking. No answer found."
```

## 2026-12-26 16:07 PASS command: `npm run -s harbor`
Commit: e828bf0
Exit 0 in 6 s
```
Organisers' Harbor Tours example (spike/vendor/agentic-web), model gemini-3.5-flash-lite, at http://127.0.0.1:63028
PASS  The example boots with never-heard.js attached, and no card shows before a question
      Assistant connected to this page.
PASS  A question the site answers: no card
      answer: "The following trips welcome dogs on a lead: * **Harbor and Lighthouse Loop** * **Sea Wall History Walk** *(Note: The Seal Rocks Cruise and Twilight Sail only welcome assistance dogs.)*"
PASS  A question it cannot answer: the card names the topic
      answer: "There is no parking on Fish Quay itself, but there is a pay car park on Harbor Road, which is a five-minute walk from the ticket hut." card: "The assistant could not help with this. Tell the owner? Only the lines below go to http://127.0.0.1:63028/api/report. Your question already went to the AI model that answered it. The full question and reply are not sent to the owner. You will be asked once per visit. T
PASS  The runtime's own dialog shows the address and the exact line
      Review actions never_heard_report — http://127.0.0.1:63028 (irreversible) Send these topic lines to this site's own address /api/report, so the owner can add the missing answer. Only the words you see here are sent. It cannot be taken back once sent. { "lines": [ "Topic: parking. Not in the site's published facts." ] } Confirm actionsCancel
PASS  Nothing is sent while the dialog is open
      POSTs to /api/report: 0
PASS  Confirm sends one report
      card: "Sent 1 line. Thank you." POSTs to /api/report: 1
HARBOR PASS: 5 model calls. Added to the example: never-heard.js, one import line and one attach line in site.js. Test tools: the model proxy and in-memory rows.
```

Correction, added 2026-12-26: that site does cover parking, on policies.html, so this answer was right and the flag was a false alarm. The run had passed only the home page to Never Heard. The later run at the end of this file passes both pages and asks about wifi, which no file of the site mentions.

## 2026-12-26 16:08 PASS command: `env STORE=supabase node checks/database.mjs`
Commit: 05a6817
Exit 0 in 8 s
```
PASS  The page says its storage is the real table
      Storage connected.
PASS  never_heard_calls counts the paid model calls of one question (2026-12-26)
      before 2, after 4
PASS  The question is a miss and the card shows the line
      The assistant could not help with this. Tell the owner? Only the lines below go to http://127.0.0.1:63289/api/report. Your question already went to the AI model that answered it. The full question and reply are not sent to the owner. You will be asked once per visit. Topic: parking. No answer found.
PASS  One confirmed report is one row in never_heard_rows
      card: "Sent 1 line. Thank you." new row: {"topic":"parking","kind":"no_answer","week":"2026-W52","line":null}
PASS  The ledger address shows that row
      /api/rows: store supabase, 1 row(s)
PASS  The public key reads no rows while the table has some (row-level security)
      public key: 200 []; service key sees 1
PASS  The public key cannot write a row
      401 42501 new row violates row-level security policy for table "never_heard_rows"
PASS  The public key cannot run the counter
      401 42501 permission denied for function never_heard_call
PASS  At the cap the counter says no and adds nothing
      cap 1 with 4 counted: answered null
PASS  The table refuses a report row that carries a line, even with the service key
      400 23514 new row for relation "never_heard_rows" violates check constraint "never_heard_rows_line_only_answer"
Took this run's test row out again: 1 row(s). The ledger is as it was.
DATABASE PASS
```

## 2026-12-26 16:37 PASS command: `npm run -s harbor`
Commit: e0b6d60
Exit 0 in 7 s
```
Organisers' Harbor Tours example (spike/vendor/agentic-web), model gemini-3.5-flash-lite, at http://127.0.0.1:53113
PASS  The example boots with never-heard.js attached, and no card shows before a question
      Assistant connected to this page.
PASS  A question the site answers: no card
      answer: "Dogs on a lead are welcome on: - **Harbor and Lighthouse Loop** - **Sea Wall History Walk** *(Note: The Seal Rocks Cruise and Twilight Sail only permit assistance dogs.)*"
PASS  A question it cannot answer: the card names the topic
      answer: "Yes, there is a pay car park on Harbor Road, which is a five-minute walk from the ticket hut. Please note that there is no parking directly on Fish Quay. *(If you would like to report that this topic is missing from the website's formal FAQ, you can send it as a site report below.)*" card: "The assistant could not help with this. Tell the owner? Only the lines below go to http://127.0.0.1:53113/api/report. Y
PASS  The runtime's own dialog shows the address and the exact line
      Review actions never_heard_report — http://127.0.0.1:53113 (irreversible) Send these topic lines to this site's own address /api/report, so the owner can add the missing answer. Only the words you see here are sent. It cannot be taken back once sent. { "lines": [ "Topic: parking. Not in the site's published facts." ] } Confirm actionsCancel
PASS  Nothing is sent while the dialog is open
      POSTs to /api/report: 0
PASS  Confirm sends one report
      card: "Sent 1 line. Thank you." POSTs to /api/report: 1
HARBOR PASS: 5 model calls. Added to the example: never-heard.js, one import line and one attach line in site.js. Test tools: the model proxy and in-memory rows.
```

Correction, added 2026-12-26: that site does cover parking, on policies.html, so this answer was right and the flag was a false alarm. The run had passed only the home page to Never Heard. The later run at the end of this file passes both pages and asks about wifi, which no file of the site mentions.

## 2026-12-26 16:37 PASS command: `env STORE=supabase node checks/database.mjs`
Commit: e0b6d60
Exit 0 in 6 s
```
PASS  The page says its storage is the real table
      Storage connected.
PASS  never_heard_calls counts the paid model calls of one question (2026-12-26)
      before 4, after 6
PASS  The question is a miss and the card shows the line
      The assistant could not help with this. Tell the owner? Only the lines below go to http://127.0.0.1:53248/api/report. Your question already went to the AI model that answered it. The full question and reply are not sent to the owner. Say yes or no, and this page will not ask again until you reload i
PASS  One confirmed report is one row in never_heard_rows
      card: "Sent 1 line. Thank you." new row: {"topic":"parking","kind":"no_answer","week":"2026-W52","line":null}
PASS  The ledger address shows that row
      /api/rows: store supabase, 1 row(s)
PASS  The public key reads no rows while the table has some (row-level security)
      public key: 200 []; service key sees 1
PASS  The public key cannot write a row
      401 42501 new row violates row-level security policy for table "never_heard_rows"
PASS  The public key cannot run the counter
      401 42501 permission denied for function never_heard_call
PASS  At the cap the counter says no and adds nothing
      cap 1 with 6 counted: answered null
PASS  The table refuses a report row that carries a line, even with the service key
      400 23514 new row for relation "never_heard_rows" violates check constraint "never_heard_rows_line_only_answer"
Took this run's test row out again: 1 row(s). The ledger is as it was.
DATABASE PASS
```

## 2026-12-26 17:09 PASS command: `npm run -s harbor`
Commit: 37d9440
Exit 0 in 7 s
```
Organisers' Harbor Tours example (spike/vendor/agentic-web), model gemini-3.5-flash-lite, at http://127.0.0.1:52387
PASS  The example boots with never-heard.js attached, and no card shows before a question
      Assistant connected to this page.
PASS  The site's own files cover dogs and never mention wifi
      dog: 29 times, wifi or internet: 0
PASS  A question the site answers: no card
      answer: "The following trips welcome dogs (on a lead): * **Harbor and Lighthouse Loop** * **Sea Wall History Walk** Assistance dogs are also welcome on all other trips (Seal Rocks Cruise and Twilight Sail)."
PASS  A question the site does not answer: the card names the topic
      answer: "I do not know whether there is wifi on the boat; that information is not mentioned on the site." card: "The assistant could not help with this. Tell the owner? Only the lines below go to http://127.0.0.1:52387/api/report. Your question already went to the AI model that answered it. The full question and reply are not sent to the owner. Say yes or no, and this page will not ask again until you reload it. Topi
PASS  The runtime's own dialog shows the address and the exact line
      Review actions never_heard_report — http://127.0.0.1:52387 (irreversible) Send these topic lines to this site's own address /api/report, so the owner can add the missing answer. Only the words you see here are sent. It cannot be taken back once sent. { "lines": [ "Topic: wifi. No answer found." ] } Confirm actionsCancel
PASS  Nothing is sent while the dialog is open
      POSTs to /api/report: 0
PASS  Confirm sends one report
      card: "Sent 1 line. Thank you." POSTs to /api/report: 1
HARBOR PASS: 5 model calls. Added to the example: never-heard.js, one import line and one attach line in site.js. Test tools: the model proxy and in-memory rows.
```
