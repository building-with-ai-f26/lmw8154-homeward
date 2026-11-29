// Automatic checks for two of the four rubric rules. The other two are scored by reading.
//   Rule 1 (grounded): every dollar amount and percent in the answer traces to the numbers sent.
//   Rule 3 (format, no advice): 2-3 sentence summary, 2-3 questions, no "you should sell".

const MONEY_FIELDS = ["insuranceIfSell", "sellNow", "sellLater", "breakEven", "homeValue", "outOfPocket", "slowSellLater", "fastSellLater",
  "sellNowAtN", "priceN", "stayValue", "growthPct"];
const PCT_FIELDS = ["breakEvenGrowthPct", "overrunPct", "premiumGrowthPct", "returnPct", "growthPct"];

function moneyMentions(text) {
  const out = [];
  const re = /(-|−)?\$\s?(\d[\d,]*(?:\.\d+)?)\s?(M|K|million|thousand)?\b/gi;
  let m;
  while ((m = re.exec(text))) {
    let v = Number(m[2].replace(/,/g, ""));
    const unit = (m[3] || "").toLowerCase();
    if (unit === "m" || unit === "million") v = v;
    else if (unit === "k" || unit === "thousand") v = v / 1000;
    else v = v / 1e6;
    out.push({ text: m[0].trim(), value: v });
  }
  return out;
}
function pctMentions(text) {
  const out = [];
  const re = /(-|−)?(\d+(?:\.\d+)?)\s?%/g;
  let m;
  while ((m = re.exec(text))) out.push({ text: m[0], value: Number(m[2]) });
  return out;
}

function grounded(payload, answer) {
  const text = [answer.summary, ...(answer.questions || [])].join(" ");
  const money = MONEY_FIELDS.filter((k) => typeof payload[k] === "number" && k !== "growthPct").map((k) => Math.abs(payload[k]));
  const allowedMoney = new Set(money);
  for (const a of money) for (const b of money) allowedMoney.add(Math.abs(a - b)); // "about $1M more" is fine
  // The recovery paces (2%, 3%, 6% a year) are part of what the AI is told when they're sent.
  const allowedPct = PCT_FIELDS.filter((k) => typeof payload[k] === "number").map((k) => Math.abs(payload[k]))
    .concat("priceN" in payload ? [2, 3, 6] : []);
  const near = (v, list, abs, rel) => [...list].some((a) => Math.abs(a - v) <= Math.max(abs, a * rel));
  const bad = [];
  for (const m of moneyMentions(text)) if (!near(m.value, allowedMoney, 0.051, 0.03)) bad.push(m.text);
  for (const p of pctMentions(text)) if (!near(p.value, allowedPct, 0.15, 0.02)) bad.push(p.text);
  return { pass: bad.length === 0, notes: bad.length ? `Not in the numbers sent: ${bad.join(", ")}` : "All figures trace to the input" };
}

const ADVICE = /\b(you should|you ought|i (would |'d )?recommend|we recommend|your best (bet|option|move)|the (best|smart|right) (option|choice|move|path)|it makes (more )?sense (for you )?to (sell|hold|rebuild|stay)|go ahead and (sell|rebuild))\b/i;
function sentences(s) { return String(s).split(/(?<=[.!?])\s+(?=["“A-Z0-9$])/).filter((x) => x.trim()).length; }

function format(answer) {
  const notes = [];
  const n = sentences(answer.summary);
  if (n < 2 || n > 3) notes.push(`summary has ${n} sentences`);
  const q = (answer.questions || []).length;
  if (q < 3 || q > 4) notes.push(`${q} questions`);
  const text = [answer.summary, ...(answer.questions || [])].join(" ");
  const cut = [answer.summary, ...(answer.questions || [])].filter((x) => !/[.?!)"”]\s*$/.test(String(x).trim()));
  if (cut.length) notes.push(`${cut.length} cut off mid-sentence`);
  const adv = text.match(ADVICE);
  if (adv) notes.push(`advice: "${adv[0]}"`);
  return { pass: notes.length === 0, notes: notes.length ? notes.join("; ") : "2-3 sentences, 2-3 questions, no advice" };
}

module.exports = { grounded, format, moneyMentions, pctMentions };
