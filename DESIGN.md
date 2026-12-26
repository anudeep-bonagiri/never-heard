# Design template: Empty Shelf Spot

He picked this one. It wins over general design rules.

- World: The stock shelf of a small food shop, where every jar has a label and the one bare spot shows what a customer asked for and could not get.
- Paper: #F3E6C6
- Ink: #2A1C12
- Accent: #00747F. Its one job: The tag on the empty spot: the one topic the agent had no answer for.
- Type: Familjen Grotesk, one family. Sentence case.
- Scene: The whole screen is the shop's shelf seen front on, each jar one thing the agent can answer, with one bare spot where a jar should stand. The visitor drags the tag onto the bare spot to mark it, and when the owner types one line a new jar drops into place. This is the whole first screen, and it is played with.
- The sketch he saw when he picked it: sketch_svg in docs/look.json. Go further than the sketch.
- First screen: "See the gap your agent had nothing for" / A visitor tags the empty spot. You fill it in one line. / button "Tag the gap"
- Mascot: Spare, in media/mascot.svg. An empty jar with a blank label is a known gap waiting for one thing to be put in it, which is what a missed question becomes for the owner.
- The groups eyes, mouth and limb in the SVG are there to animate. The mascot reacts to what the product senses or does, never for decoration.

## What the page must keep (the checks in checks/ click through it)
- The jars are the real facts in site/shop-facts.js. The bare spot is a real miss: it appears when never-heard.js flags one. The new jar is the line the owner typed. Nothing on the shelf is invented. Before any question the shelf shows only the facts.
- Asking is real: the button "Do you have parking?" stays visible on the first screen, desktop and phone, and asks at once with no key. "Tag the gap" or dragging the tag is the same as pressing `.never-heard-yes` on the card. The runtime's own `dialog` still follows, unstyled by us beyond colour and type, and says what is sent.
- Keep: `#assistant-status`, `#ns-input` visible and usable on load, `#agent-app` with the reply, `.never-heard-card` with `li` lines "Topic: ..." and `.never-heard-yes`, `#owner-weeks li` with "parking: 1 visitor report", an input and "Add answer", `#store-status`, the owner token form, a link named "ledger", and the ledger's table.
- First phone screen at 390 x 844: 60 words or fewer, every visible word counted, no sideways scroll.
- "Sample shop, not a real business" stays on the page.
- never-heard.js stays a drop-in file with no design of its own. The shelf lives in the site's own files.
- No npm packages and no build step. Copy the font's woff2 and its licence into site/fonts. Use relative addresses in HTML and CSS: the live page sits at /hackathon/open-agentic-web/.
- site/runtime/ stays unchanged.
