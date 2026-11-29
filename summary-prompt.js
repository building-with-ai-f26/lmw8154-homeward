// Instructions for the AI summary, and strict checks on what goes in and comes out.
// The AI only ever sees rounded numbers (in $ millions) and two labels. No names, no addresses.

const SYSTEM_PROMPT = `You explain a Pacific Palisades family's results from a rebuild, sell or hold calculator, after the January 2025 Palisades fire. Write in plain, warm, everyday words for a homeowner, not a finance professional.

You get their numbers already worked out, including a fair comparison and a check against the break-even price. Use them; don't redo the math.

Summary: 3 short sentences, each at most 22 words.
1. If there is a "Check these entries" section, your first sentence says plainly which entries look wrong and that they should re-check them before relying on any of this. Do not draw a conclusion from numbers flagged there.
2. Otherwise, start with the fair comparison: which path comes out ahead at the same date, and by about how much. Never compare the early-sale amount and the later-sale amount directly; they happen at different times.
3. Then say what would flip the answer: the break-even sale price and whether the pace they picked reaches it.
4. If the notes say the gap is small, say plainly that a modest change in cost, timing or price could change the answer, and give the slow-to-fast range. Don't make a small gap sound precise.
Do not add a closing sentence about projections; the page already says that.

Questions: one sentence each, at most 28 words, each starting with its label, in this order:
- "CPA:" about taxes on their specific path, using one of their figures.
- "Realtor:" ask for a range for comparable homes or lots, not a yes/no. Don't put their break-even or projected price in the question as a target.
- "Builder:" only when they own a burned lot or are rebuilding: about rebuild cost and timeline risk, using their rebuild cost or schedule.
- "Insurer:" when they own a burned lot, ask whether they can still collect the replacement-cost payout if they sell the lot and buy or build elsewhere instead, and how that changes the sell-now number. Otherwise, about what their policy covers, using one of their figures.

Rules:
- Use only the numbers provided. Never invent figures, market data or facts about the neighborhood or the law.
- Write money exactly as given, like "$3.3M" or "$950K".
- Never tell them what to do: no "you should", no "the best option", no recommending selling, holding, rebuilding or staying.
- No tax, legal or financial advice; that's what the questions are for.`;

const RESPONSE_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["summary", "questions"],
  properties: {
    summary: { type: "string" },
    questions: { type: "array", items: { type: "string" } },
  },
};

// Exactly these fields, each a number in a sane range (or one of the allowed labels).
const NUMBER_FIELDS = {
  sellInYears: [1, 15], sellNow: [-100, 100], insuranceIfSell: [0, 50], sellNowAtN: [-200, 200], sellLater: [-100, 100], priceN: [0, 300], breakEven: [-100, 200],
  breakEvenGrowthPct: [-100, 100], homeValue: [0, 100], outOfPocket: [0, 100],
  slowSellLater: [-100, 100], fastSellLater: [-100, 100],
  overrunPct: [0, 60], premiumGrowthPct: [0, 50], returnPct: [0, 10],
};
const LABELS = { situation: ["lot", "rebuilding", "standing"], speed: ["slow", "typical", "fast"] };

// Returns a clean copy, or null if anything is missing, extra or out of range.
function validateNumbers(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) return null;
  const allowed = new Set([...Object.keys(NUMBER_FIELDS), ...Object.keys(LABELS)]);
  if (Object.keys(input).some((k) => !allowed.has(k))) return null;
  const out = {};
  for (const [k, opts] of Object.entries(LABELS)) {
    if (!opts.includes(input[k])) return null;
    out[k] = input[k];
  }
  for (const [k, [lo, hi]] of Object.entries(NUMBER_FIELDS)) {
    const v = input[k];
    if (typeof v !== "number" || !Number.isFinite(v) || v < lo || v > hi) return null;
    out[k] = Math.round(v * 100) / 100;
  }
  return out;
}

const SITUATION_TEXT = {
  lot: { who: "Their home burned and they own the lot.", early: "Selling the lot now", later: "Rebuilding, then selling" },
  rebuilding: { who: "They are already rebuilding.", early: "Selling as soon as the rebuild is finished", later: "Finishing, then selling later" },
  standing: { who: "Their home survived the fire.", early: "Selling now", later: "Holding, then selling later" },
};
const PACE = { slow: -2, typical: 3, fast: 6 }; // % a year, the calculator's recovery speeds

function m$(v) { // $ millions -> "$3.3M" / "$950K" / "-$1.2M"
  if (Math.abs(v) < 0.0005) return "$0";
  const sign = v < 0 ? "-" : "", a = Math.abs(v);
  return a >= 1 ? `${sign}$${Number(a.toFixed(2))}M` : `${sign}$${Math.round(a * 1000)}K`;
}

// Things that don't add up. Contradictions can't come from the calculator, so the request is refused.
function contradictions(n) {
  const out = [];
  if (n.slowSellLater > n.fastSellLater + 0.11) out.push("slow recovery beats fast recovery");
  if (n.sellLater < Math.min(n.slowSellLater, n.fastSellLater) - 0.11 || n.sellLater > Math.max(n.slowSellLater, n.fastSellLater) + 0.11) out.push("the chosen pace is outside the slow-to-fast range");
  const grow = n.priceN / Math.max(n.homeValue, 0.01);
  if (grow < Math.pow(0.98, n.sellInYears) * 0.9 || grow > Math.pow(1.06, n.sellInYears) * 1.25 * 1.1) out.push("the projected sale price doesn't follow from the home value");
  return out;
}
// Entries that are possible but probably mistyped. The AI is told to flag them first.
function warnings(n) {
  const out = [];
  if (n.situation === "lot" && n.sellNow < 0.1) out.push(`Selling the lot now nets only ${m$(n.sellNow)}, so the lot value may be missing or mistyped.`);
  if (n.homeValue < 0.5) out.push(`The home value is ${m$(n.homeValue)}, far below anything in Pacific Palisades.`);
  if (n.situation !== "standing" && n.outOfPocket > n.homeValue * 0.6) out.push(`Rebuild costs not covered by insurance (${m$(n.outOfPocket)}) are more than half the home's value, so the rebuild cost or insurance entry may be mistyped.`);
  if (n.breakEvenGrowthPct > 15) out.push(`Breaking even needs values to rise ${n.breakEvenGrowthPct}% a year, far beyond even a fast recovery (6%).`);
  return out;
}

// What POST /api/summary does with a request: exact fields only, then a consistency check.
function prepareSummary(input) {
  const numbers = validateNumbers(input);
  if (!numbers) return { status: 400, error: "Those numbers don't look right. Reload the page and try again." };
  const bad = contradictions(numbers);
  if (bad.length) return { status: 422, error: "These results contradict each other, so they weren't sent to the AI. Reload the page and try again." };
  return { numbers, warnings: warnings(numbers) };
}

// A gap under 15% of the amounts involved is within what a few months' delay or a cost change can move.
function closeGap(n, diff) {
  const base = Math.max(Math.abs(n.sellNowAtN), Math.abs(n.sellLater), 0.01);
  return Math.abs(diff) / base < 0.15;
}

function buildUserMessage(n) {
  const t = SITUATION_TEXT[n.situation];
  const N = n.sellInYears, diff = n.sellLater - n.sellNowAtN;
  const ahead = Math.abs(diff) < 0.05 ? "The two come out about even."
    : `${diff > 0 ? t.later : t.early} comes out ahead by about ${m$(Math.abs(diff))}.`;
  const gap = n.priceN - n.breakEven;
  const paceNeeded = n.breakEvenGrowthPct <= PACE.slow ? "even a slow recovery" : n.breakEvenGrowthPct <= PACE.typical ? "a typical recovery or better" : n.breakEvenGrowthPct <= PACE.fast ? "a fast recovery" : "more than even a fast recovery";
  const lines = [
    `${t.who} Paths compared: "${t.early}" vs "${t.later}" in ${N} year${N === 1 ? "" : "s"}.`,
    `Recovery pace they picked: ${n.speed} (${PACE[n.speed] > 0 ? "+" : ""}${PACE[n.speed]}% a year). Paces available: slow -2%, typical +3%, fast +6%.`,
    "",
    `Fair comparison at the same date (year ${N}), with money from selling early earning ${n.returnPct}% a year until then:`,
    `- ${t.early}: ${m$(n.sellNowAtN)} (${m$(n.sellNow)} when it happens)`,
    `- ${t.later}: ${m$(n.sellLater)} at the ${n.speed} pace (slow ${m$(n.slowSellLater)}, fast ${m$(n.fastSellLater)})`,
    `- ${ahead}`,
    closeGap(n, diff) ? `- Note: the gap is small next to the amounts involved (${m$(Math.abs(diff))} on about ${m$(Math.max(Math.abs(n.sellNowAtN), Math.abs(n.sellLater)))}), so a modest change in rebuild cost, timing or sale price could change the answer. Across slow to fast recovery the later path nets ${m$(n.slowSellLater)} to ${m$(n.fastSellLater)}, versus ${m$(n.sellNowAtN)} for the early path.` : "",
    "",
    `Break-even: "${t.later}" beats "${t.early}" only if the home sells for more than ${m$(n.breakEven)} in year ${N}, which takes values changing about ${n.breakEvenGrowthPct}% a year from ${m$(n.homeValue)} (${paceNeeded}).`,
    `At the ${n.speed} pace the home would sell for about ${m$(n.priceN)}, ${Math.abs(gap) < 0.05 ? "right at" : gap > 0 ? `${m$(gap)} above` : `${m$(-gap)} short of`} the break-even.`,
    n.situation === "lot" ? (n.insuranceIfSell > 0 ? `Insurance they'd still collect if they sell the lot (already in the sell-now number): ${m$(n.insuranceIfSell)}.` : "They entered no insurance money for the sell-the-lot path; whether they could still collect the replacement-cost payout by buying elsewhere is an open question.") : "",
    n.situation === "standing" ? "" : n.outOfPocket < 0.0005 ? "Insurance covers the whole rebuild cost, so nothing comes out of pocket." : `Rebuild costs not covered by insurance: ${m$(n.outOfPocket)}.`,
    `Their assumptions: rebuild cost overrun ${n.overrunPct}%, insurance premiums rising ${n.premiumGrowthPct}% a year, sale money earning ${n.returnPct}% a year.`,
  ];
  const w = warnings(n);
  if (w.length) lines.push("", "Check these entries (they look mistyped):", ...w.map((x) => `- ${x}`));
  return lines.filter((l, i, a) => !(l === "" && a[i - 1] === "")).join("\n");
}

// Keep the AI's answer short and plain text. The page shows it as text, never as HTML.
function cleanAnswer(a) {
  if (!a || typeof a.summary !== "string" || !Array.isArray(a.questions)) throw new Error("bad answer");
  const clip = (s, n) => String(s).replace(/\s+/g, " ").trim().slice(0, n);
  // Cut a too-long summary at the end of a sentence, never mid-word.
  const tidy = (s) => { const t = clip(s, 700); if (t.length < 700) return t; const end = t.lastIndexOf(". "); return end > 200 ? t.slice(0, end + 1) : t; };
  return {
    summary: tidy(a.summary),
    questions: a.questions.filter((q) => typeof q === "string" && q.trim()).slice(0, 4).map((q) => clip(q, 400)),
  };
}

module.exports = { SYSTEM_PROMPT, RESPONSE_SCHEMA, validateNumbers, prepareSummary, warnings, contradictions, buildUserMessage, cleanAnswer, NUMBER_FIELDS };
