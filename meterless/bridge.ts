// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Andreas Krueger
// Meterless H-MEM behind JSON on stdin/stdout. Persistent: state.json + ledger.jsonl in FT_HMEM_DIR.
import { HMEM } from "./hmem/src/index.ts";

// H-MEM's tokenizer keeps only [a-z0-9], so "Köpenick" would become "penick". Spell umlauts out first,
// for stored memories and queries alike, so "Köpenick" and "Koepenick" meet. (hmem/src stays unedited.)
// The 64-dimension hash embedding weighs every word alike, so shared filler ("ich wohne in ... und")
// outranked the place and the complaint. Common English and German function words are dropped too.
const STOP = new Set(
  ("a an and are as at be but by do for from get has have how i if in is it me my no not of on or so that the " +
   "this to was what when with without you your " +
   "aber als am an auch auf aus bei bin bis da das dass dem den der des die du ein eine einem einen einer " +
   "es fuer habe hat ich ihr im in ist ja kann mein meine mich mir mit nach nicht noch nur oder ohne seit sie " +
   "sind so um und uns von vor wie wir wo zu zum zur").split(" "),
);
const norm = (text: string) =>
  text
    .normalize("NFC")
    .toLowerCase()
    .replace(/ä/g, "ae").replace(/ö/g, "oe").replace(/ü/g, "ue").replace(/ß/g, "ss")
    .split(/\s+/)
    .filter((w) => w && !STOP.has(w.replace(/[^a-z0-9]/g, "")))
    .join(" ");

const chunks: Buffer[] = [];
for await (const c of process.stdin) chunks.push(c as Buffer);
const req = JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}");
const hmem = new HMEM({ actor: "fasttrack-termin", persistDir: process.env.FT_HMEM_DIR ?? "runs/hmem" });

if (req.op === "remember") {
  const r = req.record;
  const m = hmem.add({
    // The patient's question is stored with the route: recall matches new questions against it.
    content: norm(`${r.question} -> ${r.route}: ${r.why}`),
    type: "factual",
    layer: "working",
    tags: ["fasttrack", `run:${r.run_id}`],
    confidence: 0.8,
    source: `fasttrack:${r.run_id}`,
  });
  process.stdout.write(JSON.stringify({ id: m.id, ledger: hmem.ledger.history(m.id).map((e) => e.action) }));
} else if (req.op === "recall") {
  // H-MEM's default threshold (0.35 after confidence) drops paraphrased questions. Without filler words the
  // scores are lower but ranked right; 0.15 keeps related ones, and the agent drops other specialties.
  const q = hmem.query(norm(String(req.query ?? "")), { topN: Number(req.limit ?? 5), threshold: Number(process.env.FT_HMEM_THRESHOLD ?? 0.15) });
  process.stdout.write(
    JSON.stringify({
      records: q.memories.map((x) => ({
        id: x.memory.id,
        content: x.memory.content,
        source: x.memory.source,
        relevance: x.relevance,
      })),
      context: q.context,
      trace: q.trace,
    }),
  );
} else {
  process.stderr.write("unknown op");
  process.exit(2);
}
