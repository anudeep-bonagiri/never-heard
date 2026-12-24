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
