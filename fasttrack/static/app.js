// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Andreas Krueger
// FastTrack Termin web UI: streams /ask/stream, renders routes with evidence, call and route actions.
// All data goes into the DOM through textContent; no innerHTML with data.
"use strict";

const $ = (id) => document.getElementById(id);

// UI language from the browser, German or English; the answer itself follows the question.
const LANG = /^de/i.test(navigator.language || "") ? "de" : "en";
const T = {
  en: {
    h1: "The fastest route to a specialist appointment in Berlin, with the reasons behind every step.",
    sub: "For statutory-insurance patients. Nemotron plans and verifies, Zetaris federates the rules and practice data, Firecrawl finds real practices, Meterless H-MEM remembers what was verified.",
    ask: "Your question", label: "Describe your situation", go: "Find the fastest route", locate: "Use my location",
    foot1: ["Not medical advice. Emergencies: ", "112", ". On-call service: 116117."],
    foot2: "Practices and waiting times in the FT_* tables are SAMPLE data; web rows link their source.",
    question: "I live in Köpenick, have knee pain for three weeks and a referral from my GP without urgency code. How do I get an orthopaedics appointment fastest?",
    examples: [
      ["Köpenick, knee, orthopaedics", "I live in Köpenick, have knee pain for three weeks and a referral from my GP without urgency code. How do I get an orthopaedics appointment fastest?"],
      ["Friedrichshain, dermatology", "I live in Friedrichshain and have a skin rash for two months. My GP gave me a referral. What is the fastest way to see a dermatologist?"],
      ["Pankow, cardiology", "I live in Pankow, my GP referred me to a cardiologist with urgency code. How fast can I get an appointment and how?"],
    ],
    steps: { plan: "Planning with Nemotron", query: "Querying Zetaris (3 sources)", web: "Searching the web (Firecrawl)", recall: "Recalling memory (Meterless H-MEM)", answer: "Writing the routes (Nemotron Ultra)", verify: "Verifying every claim" },
    acute: { title: "Acute or unsure?", life: "Life-threatening: ", call112: "call 112", urgent: "Urgent outside practice hours: on-call doctor service ", er: "Hospital emergency rooms treat emergencies.", kv: "KV Berlin on-call practices (Notdienstpraxen)" },
    noGeo: "Location is not available in this browser.", locating: "Locating…", located: "Location set; distances are shown on the cards.", notShared: "Location was not shared.",
    keyPrompt: "This app needs its access key.", working: "Working on it",
    done: (secs, n, open) => `Done in ${secs} s · ${n} steps checked · ${open ? "hide" : "show"} steps`,
    plan: (n, qs) => `${n} questions: ${qs}`, query: (ok, n, rows) => `${ok}/${n} queries answered, ${rows} evidence rows`,
    webFail: (e) => `web search failed: ${e}`, web: (q, n) => `"${q}" → ${n} practices with source links`,
    recall: (n) => `${n} earlier verified findings`, answer: (n) => `${n} routes drafted, each citing its evidence`, verify: (k, d) => `${k} routes kept, ${d} dropped`,
    skipped: "skipped", webPage: "web page", whyRoute: "Why this route", days: (d) => `≈ ${d} days`, readRoute: (n) => `Read route ${n} aloud`,
    call: "Call ", osm: "Route (OSM)", google: "Route (Google)", mapTitle: (n) => `Route to ${n} by public transport`,
    doctolib: "Search on Doctolib", tss: "Book via 116117", openSource: "Open source",
    none: "No route survived verification. Open the trace to see which steps had no evidence.", fastest: "Fastest routes", readAll: "Read all routes aloud",
    caveats: "Caveats", removed: "Removed by the verifier", unnamed: "(unnamed route)", notes: "Verifier notes: ",
    calls: (n) => `Model calls (${n})`, callHead: ["Role", "Model", "Seconds", "Tokens in/out"], trace: "Trace: every step, query and verifier note",
    sampleMode: "SAMPLE MODE (recorded model replies) · ",
    runinfo: (r, t, n, p) => `Run ${r.run_id} · source ${t.source || "?"} · web ${t.web || "off"} · memory ${t.memory || "?"} · ${n} Nemotron calls via ${p}`,
    measuring: "measuring…", kmAway: (k) => `≈ ${k} km away`, failed: "Something went wrong: ",
    mic: { "not-allowed": "Microphone blocked: allow it in the address bar", "service-not-allowed": "Speech service blocked in this browser", "network": "Speech service unreachable", "no-speech": "No speech heard, try again", "audio-capture": "No microphone found" },
    about: (d) => `About ${d} days.`, practice: (n) => `Practice: ${n}.`, phone: (p) => `Phone: ${p}.`,
    read: "Read aloud", stop: "Stop reading", speak: "Speak", speakLabel: "Speak your question", speechError: "Speech error: ", listening: "Listening… tap to stop",
  },
  de: {
    h1: "Der schnellste Weg zum Facharzttermin in Berlin, mit der Begründung für jeden Schritt.",
    sub: "Für gesetzlich Versicherte. Nemotron plant und prüft, Zetaris verbindet die Regeln und Praxisdaten, Firecrawl findet echte Praxen, Meterless H-MEM merkt sich, was geprüft wurde.",
    ask: "Ihre Frage", label: "Beschreiben Sie Ihre Situation", go: "Schnellsten Weg finden", locate: "Meinen Standort verwenden",
    foot1: ["Keine medizinische Beratung. Notfall: ", "112", ". Ärztlicher Bereitschaftsdienst: 116117."],
    foot2: "Praxen und Wartezeiten in den FT_*-Tabellen sind BEISPIELDATEN (SAMPLE); Web-Zeilen verlinken ihre Quelle.",
    question: "Ich wohne in Köpenick, habe seit drei Wochen Knieschmerzen und eine Überweisung vom Hausarzt ohne Dringlichkeitscode. Wie bekomme ich am schnellsten einen Termin beim Orthopäden?",
    examples: [
      ["Köpenick, Knie, Orthopädie", "Ich wohne in Köpenick, habe seit drei Wochen Knieschmerzen und eine Überweisung vom Hausarzt ohne Dringlichkeitscode. Wie bekomme ich am schnellsten einen Termin beim Orthopäden?"],
      ["Friedrichshain, Hautarzt", "Ich wohne in Friedrichshain und habe seit zwei Monaten einen Hautausschlag. Mein Hausarzt hat mir eine Überweisung gegeben. Wie komme ich am schnellsten zum Hautarzt?"],
      ["Pankow, Kardiologie", "Ich wohne in Pankow, mein Hausarzt hat mich mit Dringlichkeitscode zum Kardiologen überwiesen. Wie schnell bekomme ich einen Termin und wie?"],
    ],
    steps: { plan: "Planung mit Nemotron", query: "Abfrage bei Zetaris (3 Quellen)", web: "Websuche (Firecrawl)", recall: "Gedächtnis abrufen (Meterless H-MEM)", answer: "Wege schreiben (Nemotron Ultra)", verify: "Jede Aussage prüfen" },
    acute: { title: "Akut oder unsicher?", life: "Lebensgefahr: ", call112: "112 anrufen", urgent: "Dringend außerhalb der Sprechzeiten: ärztlicher Bereitschaftsdienst ", er: "Notaufnahmen der Krankenhäuser behandeln Notfälle.", kv: "KV-Notdienstpraxen in Berlin" },
    noGeo: "Standort ist in diesem Browser nicht verfügbar.", locating: "Standort wird ermittelt…", located: "Standort gesetzt; Entfernungen stehen auf den Karten.", notShared: "Standort wurde nicht geteilt.",
    keyPrompt: "Diese App braucht ihren Zugangsschlüssel.", working: "Ich arbeite daran",
    done: (secs, n, open) => `Fertig in ${secs} s · ${n} Schritte geprüft · Schritte ${open ? "ausblenden" : "zeigen"}`,
    plan: (n, qs) => `${n} Fragen: ${qs}`, query: (ok, n, rows) => `${ok}/${n} Abfragen beantwortet, ${rows} Belegzeilen`,
    webFail: (e) => `Websuche fehlgeschlagen: ${e}`, web: (q, n) => `"${q}" → ${n} Praxen mit Quellenlink`,
    recall: (n) => `${n} frühere geprüfte Ergebnisse`, answer: (n) => `${n} Wege entworfen, jeder mit Belegen`, verify: (k, d) => `${k} Wege behalten, ${d} entfernt`,
    skipped: "übersprungen", webPage: "Webseite", whyRoute: "Warum dieser Weg", days: (d) => `≈ ${d} Tage`, readRoute: (n) => `Weg ${n} vorlesen`,
    call: "Anrufen ", osm: "Route (OSM)", google: "Route (Google)", mapTitle: (n) => `Route zu ${n} mit öffentlichen Verkehrsmitteln`,
    doctolib: "Bei Doctolib suchen", tss: "Über 116117 buchen", openSource: "Quelle öffnen",
    none: "Kein Weg hat die Prüfung bestanden. Im Protokoll steht, welchen Schritten Belege fehlten.", fastest: "Schnellste Wege", readAll: "Alle Wege vorlesen",
    caveats: "Hinweise", removed: "Von der Prüfung entfernt", unnamed: "(Weg ohne Namen)", notes: "Notizen der Prüfung: ",
    calls: (n) => `Modellaufrufe (${n})`, callHead: ["Rolle", "Modell", "Sekunden", "Tokens ein/aus"], trace: "Protokoll: jeder Schritt, jede Abfrage, jede Prüfnotiz",
    sampleMode: "BEISPIELMODUS (aufgezeichnete Modellantworten) · ",
    runinfo: (r, t, n, p) => `Lauf ${r.run_id} · Quelle ${t.source || "?"} · Web ${t.web || "aus"} · Gedächtnis ${t.memory || "?"} · ${n} Nemotron-Aufrufe über ${p}`,
    measuring: "wird gemessen…", kmAway: (k) => `≈ ${k} km entfernt`, failed: "Etwas ist schiefgegangen: ",
    mic: { "not-allowed": "Mikrofon blockiert: in der Adressleiste erlauben", "service-not-allowed": "Spracherkennung in diesem Browser blockiert", "network": "Spracherkennung nicht erreichbar", "no-speech": "Nichts gehört, bitte noch einmal", "audio-capture": "Kein Mikrofon gefunden" },
    about: (d) => `Etwa ${d} Tage.`, practice: (n) => `Praxis: ${n}.`, phone: (p) => `Telefon: ${p}.`,
    read: "Vorlesen", stop: "Vorlesen stoppen", speak: "Sprechen", speakLabel: "Frage einsprechen", speechError: "Spracherkennung: ", listening: "Ich höre zu… tippen zum Beenden",
  },
}[LANG];
document.documentElement.lang = LANG;
$("t-h1").textContent = T.h1;
$("t-sub").textContent = T.sub;
$("t-ask").setAttribute("aria-label", T.ask);
$("t-label").textContent = T.label;
$("go").textContent = T.go;
$("locate").textContent = T.locate;
$("t-foot1").replaceChildren(T.foot1[0], Object.assign(document.createElement("strong"), { textContent: T.foot1[1] }), T.foot1[2]);
$("t-foot2").textContent = T.foot2;
$("q").value = T.question;
const EXAMPLES = T.examples;
const STEPS = ["plan", "query", "web", "recall", "answer", "verify"].map((k) => [k, T.steps[k]]);

let here = null;            // {lat, lon} once the visitor shares a location
const geoCache = new Map(); // address -> Promise<{lat, lon} | null>
let geoQueue = Promise.resolve();
let mapsKey = "";           // Maps Embed key from /config; empty -> OSM/Google links only
fetch("/config").then((r) => r.json()).then((c) => { if (c.maps) mapsKey = c.embed_key || ""; }).catch(() => {});

// Booking pages the user opens themselves; the app never fetches these sites.
// Doctolib slugs as Doctolib links them (checked 2026-10-27); unknown specialty -> Doctolib start page.
const DOCTOLIB = [
  [/derma|haut/i, "hautarzt"], [/ortho/i, "teilfachgebiet-orthopaedie"], [/cardio|kardio/i, "kardiologie"],
  [/ophthal|augen/i, "augenheilkunde"], [/\bENT\b|hno/i, "facharzt-fur-hno"], [/gyn|frauen/i, "frauenarzt"],
  [/neuro/i, "neurologie"],
];
const TERMINSERVICE = "https://www.116117-termine.de/"; // linked as "Termin vereinbaren" on 116117.de
// Source: kvberlin.de -> Patientenservice 116117 -> KV-Notdienstpraxen (checked 2026-10-27)
const KV_NOTDIENST = "https://www.kvberlin.de/fuer-patienten/aerztlicher-bereitschaftsdienst-116117/kv-notdienstpraxen";

function doctolibUrl(...texts) {
  for (const t of texts) for (const [re, slug] of DOCTOLIB) if (re.test(t || "")) return `https://www.doctolib.de/${slug}/berlin`;
  return "https://www.doctolib.de/";
}

function mapSrc(address) {
  const dest = encodeURIComponent(address);
  const key = encodeURIComponent(mapsKey);
  return here
    ? `https://www.google.com/maps/embed/v1/directions?key=${key}&origin=${here.lat},${here.lon}&destination=${dest}&mode=transit`
    : `https://www.google.com/maps/embed/v1/place?key=${key}&q=${dest}`;
}

// ---- acute or unsure: fixed text, the same for every question, never decided by a model ----
function acutePanel() {
  const box = el("section", "card acute");
  box.setAttribute("aria-label", T.acute.title);
  box.append(el("h2", null, T.acute.title));
  const ul = el("ul");
  const li1 = el("li");
  li1.append(T.acute.life, link("tel:112", null, T.acute.call112));
  const li2 = el("li");
  li2.append(T.acute.urgent, link("tel:116117", null, "116117"), " (", link("https://www.116117.de", null, "116117.de"), ")");
  const li3 = el("li", null, T.acute.er);
  const li4 = el("li");
  li4.append(link(KV_NOTDIENST, null, T.acute.kv));
  ul.append(li1, li2, li3, li4);
  box.append(ul);
  return box;
}
$("results").before(acutePanel());
let lastQuestion = "";

function el(tag, cls, text) {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = String(text);
  return n;
}

function link(href, cls, text) {
  const a = el("a", cls, text);
  a.href = href;
  if (!href.startsWith("tel:")) { a.target = "_blank"; a.rel = "noopener"; }
  return a;
}

// ---- examples and location ----
for (const [label, text] of EXAMPLES) {
  const b = el("button", "chip", label);
  b.type = "button";
  b.onclick = () => { $("q").value = text; $("q").focus(); };
  $("examples").append(b);
}

$("locate").onclick = () => {
  if (!navigator.geolocation) { $("locstate").textContent = T.noGeo; return; }
  $("locstate").textContent = T.locating;
  navigator.geolocation.getCurrentPosition(
    (p) => {
      here = { lat: p.coords.latitude, lon: p.coords.longitude };
      $("locstate").textContent = T.located;
      document.querySelectorAll("span[data-address]").forEach(fillDistance);
      document.querySelectorAll("iframe[data-address]").forEach((f) => { f.src = mapSrc(f.dataset.address); });
    },
    () => { $("locstate").textContent = T.notShared; },
    { enableHighAccuracy: false, timeout: 10000 },
  );
};

// Draft (WO-FT-ASK-01): with FT_ASK_AUTH=on the server answers 401 without the access key. The page
// then asks for it once and keeps it for this tab only (never in the URL, so never in a log line).
function accessKey(ask) {
  let key = null;
  try { key = sessionStorage.getItem("ft-key"); } catch (e) { /* storage blocked */ }
  if (ask) {
    key = window.prompt(T.keyPrompt) || null;
    try { if (key) sessionStorage.setItem("ft-key", key); } catch (e) { /* storage blocked */ }
  }
  return key ? { "X-FT-Key": key } : {};
}

// ---- timeline ----
function resetTimeline() {
  const ol = $("steps");
  ol.replaceChildren();
  for (const [key, title] of STEPS) {
    const li = el("li");
    li.dataset.step = key;
    li.append(el("span", "dot"), Object.assign(el("div"), {}));
    li.lastChild.append(el("div", "title", title), el("div", "detail", ""));
    ol.append(li);
  }
  setActive("plan");
  const prog = $("progress");
  prog.classList.remove("hidden", "compact");
  prog.querySelector("h2").textContent = T.working;
  prog.dataset.started = String(Date.now());
}

// After the answer, the timeline folds to one line so the routes sit right below the question.
function foldTimeline() {
  const prog = $("progress");
  const secs = Math.round((Date.now() - Number(prog.dataset.started || Date.now())) / 1000);
  const done = prog.querySelectorAll("li.done").length;
  const h2 = prog.querySelector("h2");
  h2.textContent = T.done(secs, done, false);
  h2.tabIndex = 0;
  h2.setAttribute("role", "button");
  prog.classList.add("compact");
  const toggle = () => {
    const open = prog.classList.toggle("compact") === false;
    h2.textContent = T.done(secs, done, open);
  };
  h2.onclick = toggle;
  h2.onkeydown = (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); toggle(); } };
}

function setActive(key) {
  for (const li of $("steps").children) {
    if (li.dataset.step === key && !li.classList.contains("done")) li.classList.add("active");
  }
}

function stepDetail(s) {
  switch (s.step) {
    case "plan": return T.plan((s.questions || []).length, (s.questions || []).join(" · "));
    case "query": {
      const q = s.queries || [];
      const ok = q.filter((x) => !x.error);
      const rows = ok.reduce((n, x) => n + (x.evidence || []).length, 0);
      return T.query(ok.length, q.length, rows);
    }
    case "web": return s.error ? T.webFail(s.error) : T.web(s.query, s.practices);
    case "recall": return T.recall(s.records);
    case "answer": return T.answer(s.routes);
    case "verify": return T.verify(s.kept, s.dropped);
    default: return "";
  }
}

function onStep(s) {
  const keys = STEPS.map((x) => x[0]);
  const li = [...$("steps").children].find((x) => x.dataset.step === s.step);
  if (!li) return;
  li.classList.remove("active");
  li.classList.add(s.error ? "failed" : "done");
  li.querySelector(".dot").textContent = s.error ? "!" : "✓";
  li.querySelector(".detail").textContent = stepDetail(s);
  // Web search is optional: when it is off, the next step after query is recall.
  const next = keys[keys.indexOf(s.step) + 1];
  if (next) setActive(next);
}

function skipUnfinished() {
  for (const li of $("steps").children) {
    if (!li.classList.contains("done") && !li.classList.contains("failed")) {
      li.classList.remove("active");
      li.querySelector(".detail").textContent = T.skipped;
    }
  }
}

// ---- results ----
function practiceOf(route, evidence) {
  // The first cited row that names a phone or an address is the practice to act on.
  for (const id of route.evidence || []) {
    const row = (evidence[id] || {}).row || {};
    if (row.phone || row.address) return row;
  }
  return null;
}

// ---- why: one plain line per cited fact ----
function sourceName(ev) {
  if (ev.url) { try { return new URL(ev.url).host; } catch { return T.webPage; } }
  const tables = [...String(ev.sql || "").matchAll(/\b(?:FROM|JOIN)\s+([\w.]+)/gi)].map((m) => m[1]);
  return tables.length ? "Zetaris " + [...new Set(tables)].join(" + ") : "Zetaris";
}

function factLine(row) {
  return Object.entries(row || {})
    .filter(([k, v]) => v != null && v !== "" && k !== "url")
    .slice(0, 5)
    .map(([k, v]) => `${k}: ${v}`)
    .join(" · ");
}

function whyBlock(route, evidence) {
  const det = el("details", "whyof");
  det.append(el("summary", null, T.whyRoute));
  const ol = el("ol", "facts");
  for (const id of route.evidence || []) {
    const ev = evidence[id];
    if (!ev) continue;
    const li = el("li");
    li.append(el("span", "src", `${id} · ${sourceName(ev)}`), el("span", "fact", factLine(ev.row)));
    li.append(ev.url ? link(ev.url, "q", ev.url) : el("code", "q", ev.sql));
    ol.append(li);
  }
  det.append(ol);
  return det;
}

function renderRoute(route, i, evidence) {
  const card = el("article", "card route");
  card.append(el("div", "rank", i + 1), el("h3", null, route.route));
  if (route.expected_days != null) card.append(el("span", "days", T.days(route.expected_days)));
  card.append(el("p", "why", route.why));

  const p = practiceOf(route, evidence);
  card.append(readAloudButton(T.readRoute(i + 1), () => routeSpeech(route, p)));
  if (p) {
    const box = el("div", "practice");
    if (p.name) box.append(el("strong", null, p.name));
    if (p.phone) box.append(link("tel:" + String(p.phone).replace(/[^\d+]/g, ""), "call", T.call + p.phone));
    if (p.address) {
      const dest = encodeURIComponent(p.address);
      box.append(
        link(`https://www.openstreetmap.org/directions?to=${dest}`, "link", T.osm),
        link(`https://www.google.com/maps/dir/?api=1&destination=${dest}`, "link", T.google),
      );
      const d = el("span", "dist");
      d.dataset.address = p.address;
      box.append(d);
      fillDistance(d);
    }
    card.append(box);
    if (p.address && mapsKey) {
      const f = el("iframe", "map");
      f.dataset.address = p.address;
      f.src = mapSrc(p.address);
      f.loading = "lazy";
      f.width = "100%";
      f.height = "220";
      f.title = T.mapTitle(p.name || p.address);
      f.referrerPolicy = "no-referrer-when-downgrade";
      card.append(f);
    }
  }

  const specialties = (route.evidence || []).map((id) => ((evidence[id] || {}).row || {}).specialty).join(" ");
  const book = el("div", "practice");
  book.append(
    link(doctolibUrl(specialties, route.route, lastQuestion), "link", T.doctolib),
    link(TERMINSERVICE, "link", T.tss),
  );
  card.append(book);

  const chips = el("div", "evchips");
  const detail = el("div");
  for (const id of route.evidence || []) {
    const ev = evidence[id];
    if (!ev) continue;
    const chip = el("button", "ev" + (ev.url ? " web" : ""), ev.url ? `${id} · web` : id);
    chip.type = "button";
    chip.onclick = () => {
      if (detail.dataset.open === id) { detail.replaceChildren(); detail.dataset.open = ""; return; }
      const box = el("div", "evbox");
      box.append(el("pre", "sql", ev.sql), el("pre", null, JSON.stringify(ev.row, null, 2)));
      if (ev.url) box.append(link(ev.url, null, T.openSource));
      detail.replaceChildren(box);
      detail.dataset.open = id;
    };
    chips.append(chip);
  }
  card.append(whyBlock(route, evidence), chips, detail);
  return card;
}

function renderResult(r) {
  const out = $("results");
  out.replaceChildren();
  READ_LANG = r.language === "German" ? "de-DE" : "en-US"; // read aloud in the answer's language
  const evidence = r.evidence || {};
  if (!(r.routes || []).length) {
    out.append(el("div", "card error", T.none));
  } else {
    const head = el("div", "resulthead");
    head.append(el("h2", null, T.fastest), readAloudButton(T.readAll,
      () => r.routes.map((route) => routeSpeech(route, practiceOf(route, evidence))).join(" ")));
    out.append(head);
  }
  (r.routes || []).forEach((route, i) => out.append(renderRoute(route, i, evidence)));

  if ((r.caveats || []).length) {
    const c = el("section", "card");
    c.append(el("h2", null, T.caveats));
    const ul = el("ul", "caveats");
    for (const x of r.caveats) ul.append(el("li", null, x));
    c.append(ul);
    out.append(c);
  }

  if ((r.dropped || []).length) {
    const c = el("section", "card dropped");
    c.append(el("h2", null, T.removed));
    const ul = el("ul");
    for (const d of r.dropped) {
      const li = el("li");
      li.append(el("strong", null, d.route || T.unnamed), el("span", null, " — " + (d.note || d.reason || "")));
      ul.append(li);
    }
    c.append(ul);
    if (!r.dropped.some((d) => d.note) && (r.verifier_notes || []).length) {
      c.append(el("p", "muted", T.notes + r.verifier_notes.join(" · ")));
    }
    out.append(c);
  }

  if ((r.model_calls || []).length) {
    const c = el("details", "card calls");
    c.append(el("summary", null, T.calls(r.model_calls.length)));
    const table = el("table");
    const head = el("tr");
    for (const h of T.callHead) head.append(el("th", null, h));
    table.append(head);
    for (const m of r.model_calls) {
      const tr = el("tr");
      for (const v of [m.role, String(m.model || "").replace(/^nvidia\//, "") + (m.served_model && m.served_model !== m.model ? ` → ${m.served_model}` : "") + (m.provider ? ` via ${m.provider}` : ""), m.seconds, `${m.tokens_in ?? "?"}/${m.tokens_out ?? "?"}`]) tr.append(el("td", null, v));
      table.append(tr);
    }
    c.append(table);
    out.append(c);
  }

  const t = r.trace || {};
  const det = el("details", "card trace");
  det.append(el("summary", null, T.trace), el("pre", null, JSON.stringify(t.steps || [], null, 2)));
  out.append(det);

  $("runinfo").textContent = (r.sample_mode ? T.sampleMode : "") +
    T.runinfo(r, t, (r.model_calls || []).length, ((r.model_calls || [])[0] || {}).provider || "nvidia-api");
}

// ---- distance (Nominatim, sequential, at most one request per second, cached) ----
function geocode(address) {
  if (!geoCache.has(address)) {
    const job = geoQueue.then(async () => {
      try {
        const q = encodeURIComponent(address + ", Berlin");
        const res = await fetch(`https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${q}`, { headers: { Accept: "application/json" } });
        const hit = (await res.json())[0];
        return hit ? { lat: +hit.lat, lon: +hit.lon } : null;
      } catch { return null; }
    });
    geoQueue = job.then(() => new Promise((ok) => setTimeout(ok, 1100)));
    geoCache.set(address, job);
  }
  return geoCache.get(address);
}

function km(a, b) {
  const R = 6371, rad = (x) => (x * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat), dLon = rad(b.lon - a.lon);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

async function fillDistance(node) {
  if (!here) return;
  node.textContent = T.measuring;
  const at = await geocode(node.dataset.address);
  node.textContent = at ? T.kmAway(km(here, at).toFixed(1)) : "";
}

// ---- ask ----
async function ask() {
  const question = $("q").value.trim();
  if (!question) return;
  lastQuestion = question;
  $("go").disabled = true;
  $("results").replaceChildren();
  resetTimeline();
  try {
    const post = (key) => fetch("/ask/stream", {
      method: "POST",
      headers: { "Content-Type": "application/json", ...key },
      body: JSON.stringify({ question }),
    });
    let res = await post(accessKey(false));
    if (res.status === 401) res = await post(accessKey(true));
    if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`);
    const reader = res.body.getReader();
    const dec = new TextDecoder();
    let buf = "";
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
      let nl;
      while ((nl = buf.indexOf("\n")) >= 0) {
        const line = buf.slice(0, nl).trim();
        buf = buf.slice(nl + 1);
        if (!line) continue;
        const msg = JSON.parse(line);
        if (msg.step) onStep(msg.step);
        else if (msg.result) {
          skipUnfinished();
          renderResult(msg.result);
          foldTimeline();
          const first = document.querySelector("#results article.route");
          if (first) first.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" });
        }
        else if (msg.error) throw new Error(msg.error);
      }
    }
  } catch (e) {
    skipUnfinished();
    $("results").replaceChildren(el("div", "card error", T.failed + e.message));
  } finally {
    $("go").disabled = false;
  }
}

$("go").onclick = ask;
$("q").addEventListener("keydown", (e) => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) ask(); });

// ---- speech: Web Speech API only, started by the user, never auto-played ----
// Recognition follows the UI language; reading follows the language the answer was written in.
const SPEECH_LANG = LANG === "de" ? "de-DE" : "en-US";
let READ_LANG = "en-US";
let speakingBtn = null;
let utterances = []; // kept referenced: Chrome drops utterances that are garbage-collected mid-speech
const MIC_ERRORS = T.mic;
function pickVoice() {
  const voices = speechSynthesis.getVoices();
  return voices.find((v) => v.lang === READ_LANG) || voices.find((v) => (v.lang || "").slice(0, 2) === READ_LANG.slice(0, 2)) || null;
}
if ("speechSynthesis" in window) speechSynthesis.getVoices(); // starts loading the voice list early
function speakText(text, onDone) {
  speechSynthesis.cancel();
  const voice = pickVoice();
  // Short chunks: Chrome stops long utterances after ~15 s.
  utterances = (text.match(/[^.!?]+[.!?]*/g) || [text]).map((chunk) => {
    const u = new SpeechSynthesisUtterance(chunk.trim());
    u.lang = READ_LANG;
    if (voice) u.voice = voice;
    u.onerror = onDone;
    return u;
  });
  utterances[utterances.length - 1].onend = onDone;
  // speak() right after cancel() is dropped by Chrome; a short delay lets the cancel settle.
  setTimeout(() => utterances.forEach((u) => speechSynthesis.speak(u)), 150);
}

function routeSpeech(route, p) {
  const parts = [route.route + "."];
  if (route.expected_days != null) parts.push(T.about(route.expected_days));
  if (route.why) parts.push(route.why);
  if (p && p.name) parts.push(T.practice(p.name));
  if (p && p.phone) parts.push(T.phone(p.phone));
  return parts.join(" ");
}

function stopReading() {
  if (!speakingBtn) return;
  speakingBtn.setAttribute("aria-pressed", "false");
  speakingBtn.textContent = T.read;
  speakingBtn = null;
}

function readAloudButton(label, text) {
  const b = el("button", "ghost speak", T.read);
  b.type = "button";
  b.setAttribute("aria-label", label);
  b.setAttribute("aria-pressed", "false");
  if (!("speechSynthesis" in window)) { b.hidden = true; return b; }
  b.onclick = () => {
    const again = speakingBtn === b;
    speechSynthesis.cancel();
    stopReading();
    if (again) return; // second press stops
    speakingBtn = b;
    b.setAttribute("aria-pressed", "true");
    b.textContent = T.stop;
    speakText(text(), () => { if (speakingBtn === b) stopReading(); });
  };
  return b;
}

(function micButton() {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) return; // unsupported: no button
  const mic = el("button", "ghost mic", T.speak);
  mic.type = "button";
  mic.setAttribute("aria-label", T.speakLabel);
  mic.setAttribute("aria-pressed", "false");
  let rec = null;
  const done = () => { rec = null; mic.setAttribute("aria-pressed", "false"); mic.classList.remove("listening"); mic.textContent = T.speak; };
  mic.onclick = () => {
    if (rec) { rec.stop(); return; }
    rec = new SR();
    rec.lang = SPEECH_LANG;
    rec.interimResults = true;
    rec.onresult = (e) => { $("q").value = [...e.results].map((x) => x[0].transcript).join(""); }; // interim, then final; never submits
rec.onend = () => { if (rec) done(); };
    rec.onerror = (e) => {
      done();
      mic.textContent = MIC_ERRORS[e.error] || T.speechError + e.error;
      setTimeout(() => { if (!rec) mic.textContent = T.speak; }, 4000);
    };
    rec.start();
    mic.setAttribute("aria-pressed", "true");
    mic.classList.add("listening");
    mic.textContent = T.listening;
  };
  $("go").after(mic);
})();
