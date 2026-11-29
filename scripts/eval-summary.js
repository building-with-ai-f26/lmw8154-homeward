// Runs the 10 AI-summary test cases through the same code the live app uses, and saves the
// answers plus the automatic checks. Costs about 1 cent per case (real AI calls).
//
//   npm run eval -- before      -> evals/results-before.json
//   npm run eval -- after       -> evals/results-after.json
//
// Reads OPENROUTER_API_KEY from .env (never printed). Saves only the test numbers and answers.
const fs = require("fs");
const path = require("path");
const C = require("../public/calc.js");
const SP = require("../summary-prompt.js");
const { callModel, MODEL } = require("../server.js");
const cases = require("../evals/cases.js");
const checks = require("../evals/checks.js");

const label = (process.argv[2] || "").replace(/[^a-z0-9-]/gi, "");
if (!label) { console.error("Say which run this is: npm run eval -- before   (or: after)"); process.exit(1); }

const KIND = { monthlyCarry: "monthly", monthlyInsurance: "monthly", yearsToRebuild: "years", sellInYears: "years", sellingCostPct: "percent", returnPct: "percent" };

// What the Decide page would send for this case.
function fromPage(tc) {
  const state = Object.assign({}, C.DEFAULTS, { homeValueStanding: 3.0 }, tc.set || {});
  const typed = {}, unreadable = new Set();
  for (const [k, text] of Object.entries(tc.typed || {})) {
    const v = C.parseAmount(KIND[k] || "dollars", text);
    typed[k] = { text, read_as: v };
    if (v !== null) state[k] = v; // the page ignores text it can't read and keeps the old value
    else unreadable.add(k);
  }
  const blanks = new Set(tc.blanks || []);
  if (typeof C.summaryBlocker === "function") {
    const msg = C.summaryBlocker(blanks, unreadable);
    if (msg) return { typed, blocked: msg };
  }
  const inputs = Object.assign({}, state);
  if (state.situation === "standing") inputs.homeValue = state.homeValueStanding;
  const result = C.run(inputs);
  return { typed, calculatorUsed: result.inputs, payload: C.roundedForSummary(result) };
}

// What the server would do with that request (the same checks as POST /api/summary).
function serverCheck(payload) {
  if (typeof SP.prepareSummary === "function") return SP.prepareSummary(payload);
  const numbers = SP.validateNumbers(payload);
  return numbers ? { numbers } : { status: 400, error: "Those numbers don't look right. Reload the page and try again." };
}

(async () => {
  const out = { run: label, model: MODEL, date: new Date().toISOString(), cases: [] };
  let cost = 0;
  for (const tc of cases) {
    const row = { id: tc.id, group: tc.group, title: tc.title, what: tc.what };
    process.stdout.write(`${tc.id} ${tc.title} ... `);
    let payload;
    if (tc.raw) payload = tc.raw;
    else {
      const page = fromPage(tc);
      row.typed = page.typed;
      if (page.blocked) { row.result = "blocked_on_page"; row.message = page.blocked; out.cases.push(row); console.log("blocked on page"); continue; }
      row.calculatorUsed = page.calculatorUsed;
      payload = page.payload;
    }
    row.sent = payload;
    const prepared = serverCheck(payload);
    if (prepared.error) { row.result = "rejected_by_server"; row.message = `${prepared.status}: ${prepared.error}`; out.cases.push(row); console.log("rejected by server"); continue; }
    row.userMessage = SP.buildUserMessage(prepared.numbers);
    if (prepared.warnings && prepared.warnings.length) row.warnings = prepared.warnings;
    const t0 = Date.now();
    try {
      const { answer, cost: c } = await callModel(prepared.numbers);
      row.result = "answered";
      row.answer = answer;
      row.ms = Date.now() - t0;
      row.cost = c;
      cost += c || 0;
      row.auto = { grounded: checks.grounded(prepared.numbers, answer), format: checks.format(answer) };
      console.log(`ok (${(row.ms / 1000).toFixed(1)}s) grounded:${row.auto.grounded.pass ? "pass" : "FAIL"} format:${row.auto.format.pass ? "pass" : "FAIL"}`);
    } catch (e) {
      row.result = "error";
      row.message = e.message;
      console.log("error: " + e.message);
    }
    out.cases.push(row);
  }
  out.totalCost = Math.round(cost * 10000) / 10000;
  const file = path.join(__dirname, "..", "evals", `results-${label}.json`);
  fs.writeFileSync(file, JSON.stringify(out, null, 1));
  console.log(`\nSaved ${path.relative(process.cwd(), file)}. AI cost this run: $${out.totalCost}`);
})();
