// The shop's shelf. Every jar is one fact from shop-facts.js, or one line the owner added.
// A bare spot is a miss never-heard.js flagged in this visit: the shelf reads it from the
// card's own lines. Nothing here is invented, and nothing here sends anything: dropping the
// tag presses the card's own "Review and send" button, and the runtime asks after that.
import { shopFacts } from "./shop-facts.js";

// Every jar is full to the same line: a full jar is an answer the shop has. The colour says
// what kind: light for the shop's details, dark for a pizza, mid with a cloth lid for a line
// the owner added.
const TONES = { shop: "#D8BF86", pizza: "#A9743F", owner: "#C29A5B" };
const still = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const wide = () => matchMedia("(min-width: 900px)").matches;

function jarSvg(kind, { empty = false, cloth = false } = {}) {
  const y = 32;
  if (empty) {
    return `<svg viewBox="0 0 100 120" aria-hidden="true" focusable="false"><ellipse class="dust" cx="50" cy="116" rx="40" ry="4" fill="#2A1C12" opacity=".16"/><g fill="none" stroke="#2A1C12" stroke-width="3" stroke-dasharray="5 7" stroke-linecap="round"><rect x="20" y="4" width="60" height="14" rx="4"/><rect x="8" y="18" width="84" height="98" rx="17"/></g></svg>`;
  }
  const lid = cloth
    ? `<path d="M14 20 Q16 2 50 2 Q84 2 86 20 Q74 14 62 20 Q50 14 38 20 Q26 14 14 20Z" fill="#E3D2A8" stroke="#2A1C12" stroke-width="3" stroke-linejoin="round"/><rect x="20" y="14" width="60" height="4" fill="#2A1C12"/>`
    : `<rect x="20" y="3" width="60" height="15" rx="4" fill="#2A1C12"/><rect x="26" y="7" width="48" height="2.5" rx="1.2" fill="#6B5140"/>`;
  return `<svg viewBox="0 0 100 120" aria-hidden="true" focusable="false"><rect x="8" y="17" width="84" height="100" rx="17" fill="#FBF4E0" stroke="#2A1C12" stroke-width="4"/><path d="M12 ${y} q19 -7 38 0 t38 0 V102 a11 11 0 0 1 -11 11 H23 a11 11 0 0 1 -11 -11 Z" fill="${TONES[kind] || TONES.shop}"/><rect class="glint" x="16" y="27" width="6" height="30" rx="3" fill="#fff"/><g class="lid">${lid}</g></svg>`;
}

/** The jars: one per published fact, then one per line the owner added. */
function jars() {
  const f = shopFacts();
  const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
  return [
    { key: "address", label: "Address", text: `${f.address}.` },
    { key: "phone", label: "Phone", text: f.phone },
    { key: "hours", label: "Hours", text: f.hours },
    { key: "orders", label: "Orders", text: f.orders },
    ...f.pizzas.map((p) => ({ key: `pizza:${p.name}`, label: p.name, kind: "pizza", text: `${p.price}. ${cap(p.ingredients)}. ${cap(p.diet)}. Allergens: ${p.allergens}.` })),
    { key: "size", label: "Size", text: `${f.size}.` },
    { key: "kitchen", label: "Kitchen", text: `${f.kitchen}.` },
    ...f.ownerAdded.map((row) => ({ key: `owner:${row.topic}:${row.line}`, label: row.topic, text: row.line, owner: true, kind: "owner", topic: row.topic })),
  ];
}

export function initShelf({ scene, shelf, slip, mount, tag, spare, says, askButton, onFill }) {
  const seen = new Set();      // owner jars already on the shelf, so only a new one drops
  let first = true;
  let gaps = [];               // topics on the card right now
  const sent = new Set();      // topics this visit sent, still waiting for the owner
  const filledHere = new Set();// topics this visit sent that the owner has since filled
  let pending = false;         // the tag is on the spot and the runtime is asking
  let open = null;             // the jar whose slip is showing

  const el = (name, props = {}, html) => { const node = Object.assign(document.createElement(name), props); if (html) node.innerHTML = html; return node; };
  const say = (text, mood) => { says.textContent = text || ""; if (mood !== undefined) setMood(mood); };
  function setMood(mood) { spare.dataset.mood = mood || ""; }

  function state() {
    return pending ? "pending" : gaps.length ? "gap" : sent.size ? "sent" : "idle";
  }

  function render() {
    const list = jars();
    const ownerTopics = new Set(list.filter((j) => j.owner).map((j) => j.topic));
    for (const topic of [...sent]) if (ownerTopics.has(topic)) { sent.delete(topic); filledHere.add(topic); }
    const spots = [...new Set([...sent, ...gaps])].filter((topic) => !ownerTopics.has(topic) || gaps.includes(topic));
    const per = wide() ? 6 : 4;
    const cells = [...list.map((jar, i) => ({ jar, i })), ...spots.map((topic) => ({ topic }))];
    while (cells.length % per || cells.length < 12) cells.push({});
    closeSlip();
    shelf.replaceChildren();
    shelf.style.setProperty("--cols", per);
    let dropped = null;
    cells.forEach((cell, n) => {
      const li = el("li", { className: "slot" });
      li.style.setProperty("--i", n);
      if (cell.jar) {
        const { jar, i } = cell;
        const tagged = jar.owner && filledHere.has(jar.topic);
        const button = el("button", { type: "button", className: `jar${jar.owner ? " added" : ""}` }, `${jarSvg(jar.kind, { cloth: jar.owner })}<span class="jar-label">${escape(jar.label)}</span>${tagged ? `<span class="hang small" aria-hidden="true"></span>` : ""}`);
        button.setAttribute("aria-expanded", "false");
        button.setAttribute("aria-label", jar.owner ? `${jar.label}, added by the owner` : jar.label);
        button.addEventListener("click", () => toggleSlip(button, jar));
        if (jar.owner && !seen.has(jar.key)) { if (!first) { button.classList.add("drop"); dropped = button; } seen.add(jar.key); }
        if (first) button.classList.add("settle");
        li.append(button);
      } else if (cell.topic) {
        const isSent = sent.has(cell.topic) && !gaps.includes(cell.topic);
        const hung = isSent || pending;
        const button = el("button", { type: "button", className: `spot${hung ? " tagged" : ""}` }, `${jarSvg("", { empty: true })}${hung ? `<span class="hang">${escape(cell.topic)}</span>` : `<span class="jar-label gap-label" aria-hidden="true">${escape(cell.topic)}?</span>`}`);
        button.dataset.topic = cell.topic;
        button.setAttribute("aria-label", isSent ? `Empty spot, tagged: ${cell.topic}. Go to the owner's list to fill it.` : `Empty spot: ${cell.topic}. Flag this for the owner.`);
        button.addEventListener("click", () => (isSent ? onFill(cell.topic) : tagIt()));
        li.append(button);
      } else {
        li.setAttribute("aria-hidden", "true");
      }
      shelf.append(li);
    });
    first = false;
    scene.dataset.state = state();
    tag.classList.toggle("used", pending);
    if (dropped) celebrate(dropped);
  }

  function celebrate(jar) {
    say("A new jar. Ask again and get the answer.", "happy");
    if (!still()) {
      jar.closest(".shelf-wrap").scrollIntoView({ block: "nearest", behavior: "smooth" });
      for (const other of shelf.querySelectorAll(".jar:not(.drop)")) other.classList.add("shake");
      const puff = el("span", { className: "puff", ariaHidden: "true" });
      jar.parentElement.append(puff);
      setTimeout(() => { puff.remove(); for (const other of shelf.querySelectorAll(".shake")) other.classList.remove("shake"); }, 1200);
    } else jar.closest(".shelf-wrap").scrollIntoView({ block: "nearest" });
  }

  const escape = (text) => String(text).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

  // A jar opens: its lid lifts and a slip shows the fact it holds, word for word.
  function toggleSlip(button, jar) {
    if (open === button) { closeSlip(); return; }
    closeSlip();
    open = button;
    button.setAttribute("aria-expanded", "true");
    button.classList.add("open");
    slip.replaceChildren(el("strong", { textContent: jar.label }), el("span", { textContent: ` ${jar.text}` }), ...(jar.owner ? [el("em", { textContent: " Added by the owner." })] : []));
    slip.hidden = false;
    const wrap = slip.parentElement.getBoundingClientRect(), cell = button.parentElement.getBoundingClientRect();
    const width = slip.offsetWidth, height = slip.offsetHeight;
    const left = Math.max(8, Math.min(cell.left - wrap.left + cell.width / 2 - width / 2, wrap.width - width - 8));
    const below = cell.bottom - wrap.top + 4;
    slip.style.left = `${left}px`;
    slip.style.top = `${below + height > wrap.height + 40 ? Math.max(0, cell.top - wrap.top - height + 14) : below}px`;
  }
  function closeSlip() {
    if (!open) return;
    open.setAttribute("aria-expanded", "false");
    open.classList.remove("open");
    open = null;
    slip.hidden = true;
  }
  document.addEventListener("keydown", (event) => { if (event.key === "Escape") closeSlip(); });
  document.addEventListener("pointerdown", (event) => { if (open && !event.target.closest(".jar, .slip")) closeSlip(); });

  // The card is the source of truth for what was missed. Read its lines whenever it changes.
  function readCard() {
    const lines = [...mount.querySelectorAll(".never-heard-card li span")].map((node) => (/^Topic: (.+?)\. /.exec(node.textContent) || [])[1]).filter(Boolean);
    const had = gaps.length, wasPending = pending;
    gaps = lines;
    if (!gaps.length) pending = false;
    if (gaps.length && !had) {
      // Keep the assistant's reply in view, and add what to do about it.
      const reply = says.textContent.startsWith("Assistant:") ? `${says.textContent} ` : "";
      say(`${reply}Nothing on the shelf for ${gaps.join(" or ")}. Drag the tag to the bare spot, or press it.`, "gap");
    }
    if (!gaps.length && (had || wasPending) && !sent.size) { say("Nothing was sent.", ""); resetTag(); }
    render();
  }
  new MutationObserver(readCard).observe(mount, { childList: true, subtree: true, characterData: true });

  window.addEventListener("never-heard:sent", (event) => {
    for (const line of event.detail?.lines || []) { const topic = (/^Topic: (.+?)\. /.exec(line) || [])[1]; if (topic) sent.add(topic); }
    pending = false;
    say("Tagged. The owner sees the topic and nothing else.", "happy");
    render();
  });

  // Cancelled in the runtime's dialog, or it failed. The lines are still on the card.
  window.addEventListener("never-heard:back", () => {
    pending = false;
    resetTag();
    say("Nothing was sent. The lines are still on the card.", "gap");
    render();
  });

  // The tag. A press sends it to the spot. A drag carries it there by hand.
  const yes = () => mount.querySelector(".never-heard-yes");
  const spot = () => shelf.querySelector(".spot:not(.tagged)");
  function resetTag() { tag.style.transition = ""; tag.style.transform = ""; tag.classList.remove("held", "used"); }

  function land() {
    const button = yes();
    if (!button) { resetTag(); return; }
    pending = true;
    render();
    resetTag();
    tag.classList.add("used");
    say("Check the lines, then confirm.", "gap");
    button.click(); // the same as pressing "Review and send" on the card
  }

  function tagIt() {
    if (state() === "pending") return;
    if (!gaps.length || !yes()) {
      const done = sent.size + filledHere.size > 0;
      say(done ? "You answered the card already. Reload the page to flag more." : "No gap yet. Ask something first.", "");
      if (!done && !still()) { askButton.classList.remove("nudge"); void askButton.offsetWidth; askButton.classList.add("nudge"); }
      return;
    }
    const target = spot();
    if (!target || still()) { land(); return; }
    const from = tag.getBoundingClientRect(), to = target.getBoundingClientRect();
    const dx = to.left + to.width / 2 - (from.left + from.width / 2), dy = to.top + to.height / 2 - (from.top + from.height / 2);
    const flight = tag.animate([
      { transform: "translate(0,0) rotate(0deg)" },
      { transform: `translate(${dx * 0.55}px, ${dy * 0.5 - 46}px) rotate(-14deg) scale(1.06)`, offset: 0.55 },
      { transform: `translate(${dx}px, ${dy}px) rotate(-6deg) scale(.82)` },
    ], { duration: 460, easing: "cubic-bezier(.3,.7,.3,1)" });
    flight.onfinish = land;
  }

  let drag = null, justDragged = false;
  tag.addEventListener("pointerdown", (event) => {
    if (state() !== "gap" || event.button > 0) return;
    drag = { id: event.pointerId, x: event.clientX, y: event.clientY, lastX: event.clientX, tilt: 0, moved: false };
    tag.setPointerCapture(event.pointerId);
  });
  tag.addEventListener("pointermove", (event) => {
    if (!drag || event.pointerId !== drag.id) return;
    const dx = event.clientX - drag.x, dy = event.clientY - drag.y;
    if (!drag.moved && Math.hypot(dx, dy) < 6) return;
    drag.moved = true;
    tag.classList.add("held");
    // The tag hangs from the finger: it leans against the way it is pulled, and settles.
    drag.tilt = drag.tilt * 0.8 + Math.max(-18, Math.min(18, (event.clientX - drag.lastX) * 1.6)) * 0.2;
    drag.lastX = event.clientX;
    tag.style.transition = "none";
    tag.style.transform = `translate(${dx}px, ${dy}px) rotate(${drag.tilt.toFixed(1)}deg) scale(1.05)`;
    const target = spot();
    if (target) target.classList.toggle("near", near(target, event));
  });
  const near = (target, event) => {
    const box = target.getBoundingClientRect();
    return Math.hypot(event.clientX - (box.left + box.width / 2), event.clientY - (box.top + box.height / 2)) < Math.max(70, box.width * 0.8);
  };
  const release = (event) => {
    if (!drag || event.pointerId !== drag.id) return;
    const moved = drag.moved;
    drag = null;
    if (!moved) return;
    justDragged = true;
    setTimeout(() => { justDragged = false; }, 0);
    const target = spot();
    if (event.type === "pointerup" && target && near(target, event)) { land(); return; }
    target?.classList.remove("near");
    tag.classList.remove("held");
    tag.style.transition = still() ? "none" : "transform .38s cubic-bezier(.2,1.5,.4,1)";
    tag.style.transform = "";
  };
  tag.addEventListener("pointerup", release);
  tag.addEventListener("pointercancel", release);
  tag.addEventListener("click", (event) => { if (justDragged) { event.preventDefault(); return; } tagIt(); });

  // Spare looks where the pointer is. One style write per frame.
  const eyes = spare.querySelector(".eyes");
  let frame = 0;
  scene.addEventListener("pointermove", (event) => {
    if (frame || still()) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      const box = spare.getBoundingClientRect();
      const dx = event.clientX - (box.left + box.width / 2), dy = event.clientY - (box.top + box.height / 2);
      const far = Math.hypot(dx, dy) || 1;
      eyes.style.transform = `translate(${(dx / far * 5).toFixed(1)}px, ${(dy / far * 4).toFixed(1)}px)`;
    });
  }, { passive: true });

  matchMedia("(min-width: 900px)").addEventListener("change", render);
  render();
  return { render, say, setMood };
}
