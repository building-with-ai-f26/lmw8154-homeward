// Homeward calculator: all the math, in one place, with no network calls.
// Runs in the browser (window.HomewardCalc) and in Node for tests (require("./calc.js")).
// Every dollar figure is in millions. Every percent input is a whole number (6 means 6%).
//
// Simplifications (shown to users on the page):
//   - Rent counts only while the family is out of their home during a rebuild and insurance
//     has stopped paying for housing. Other living costs happen on every path and are left out.
//   - Money from selling now is assumed to earn `returnPct` a year, so paths are
//     compared at the same future date.
//   - Recovery speeds are assumptions the user picks, not forecasts.
(function (root) {
  "use strict";

  const SPEEDS = {
    slow:    { label: "Slow",    growthPct: -2, note: "Values slip about 2% a year while the area rebuilds." },
    typical: { label: "Typical", growthPct: 3,  note: "Values grow about 3% a year once homes are rebuilt." },
    fast:    { label: "Fast",    growthPct: 6,  note: "Values grow about 6% a year as buyers return." },
  };

  const SITUATIONS = {
    lot:        { label: "Burned lot",    paths: ["Sell the lot now", "Rebuild, then sell", "Rebuild and stay"] },
    rebuilding: { label: "Rebuilding",    paths: ["Sell when finished", "Finish, then sell later", "Finish and stay"] },
    standing:   { label: "Home survived", paths: ["Sell now", "Hold, then sell", "Stay"] },
  };

  // Example numbers shown on first visit. Clearly labeled as examples on the page.
  const DEFAULTS = {
    situation: "lot",
    lotValue: 2.4,          // what the lot would sell for today
    homeValue: 4.6,         // home once rebuilt, in today's dollars (standing: home today)
    rebuildCostLeft: 1.8,
    insuranceLeft: 0.9,     // insurance money still to come for the rebuild
    insuranceIfSell: 0,     // insurance you'd still get if you sell the lot instead
    monthlyCarry: 0.0055,   // $5,500 a month: mortgage, property tax, HOA, upkeep
    monthlyInsurance: 0.004,// $4,000 a month
    sellingCostPct: 6,
    yearsToRebuild: 2,
    sellInYears: 3,
    returnPct: 4,
    speed: "typical",
    overrunPct: 10,
    premiumGrowthPct: 15,
    newCodePremiumPct: 0,
    builderMarginPct: 15,   // "What's your lot worth to a builder?": the builder's profit target (a guess)
    builderRatePct: 8,      // and what the builder pays to borrow (a guess)
    monthlyRent: 0.012,     // $12,000 a month: rent where they live while out of their home
    aleMonthsLeft: 13,      // months insurance still pays for housing (additional living expenses)
  };

  // Limits keep the math sane and are also what the server accepts for the AI summary.
  const LIMITS = {
    lotValue: [0, 50], homeValue: [0.1, 100], rebuildCostLeft: [0, 50], insuranceLeft: [0, 50],
    insuranceIfSell: [0, 50], monthlyCarry: [0, 1], monthlyInsurance: [0, 0.5],
    sellingCostPct: [0, 15], yearsToRebuild: [1, 6], sellInYears: [1, 15], returnPct: [0, 10],
    overrunPct: [0, 60], premiumGrowthPct: [0, 50], newCodePremiumPct: [0, 25],
    builderMarginPct: [5, 30], builderRatePct: [3, 15], monthlyRent: [0, 0.1], aleMonthsLeft: [0, 48],
  };

  function clamp(v, lo, hi) { return Math.min(hi, Math.max(lo, v)); }

  // Fill gaps with defaults and keep every number inside its limits.
  function normalize(input) {
    // Copy only the fields we know, so odd keys in a shared link (like "__proto__") are ignored.
    const s = Object.assign({}, DEFAULTS);
    const src = input && typeof input === "object" ? input : {};
    for (const k of Object.keys(DEFAULTS)) if (Object.prototype.hasOwnProperty.call(src, k)) s[k] = src[k];
    if (!SITUATIONS[s.situation]) s.situation = DEFAULTS.situation;
    if (!SPEEDS[s.speed]) s.speed = DEFAULTS.speed;
    for (const k of Object.keys(LIMITS)) {
      const n = Number(s[k]);
      s[k] = Number.isFinite(n) ? clamp(n, LIMITS[k][0], LIMITS[k][1]) : DEFAULTS[k];
    }
    s.yearsToRebuild = Math.round(s.yearsToRebuild);
    s.sellInYears = Math.round(s.sellInYears);
    s.aleMonthsLeft = Math.round(s.aleMonthsLeft);
    // Selling later has to happen after the rebuild is finished.
    if (s.situation !== "standing") s.sellInYears = Math.max(s.sellInYears, s.yearsToRebuild + 1);
    return s;
  }

  // Carrying costs for t whole years. Insurance grows by premiumGrowthPct each year.
  function carrying(s, t) {
    let total = s.monthlyCarry * 12 * t;
    for (let k = 0; k < t; k++) total += s.monthlyInsurance * 12 * Math.pow(1 + s.premiumGrowthPct / 100, k);
    return total;
  }

  // Rent the family pays themselves while they're out of their home: the months the rebuild
  // still needs beyond what insurance pays for housing. A family that sells the lot moves on
  // to a home bought with the sale money, which the model already counts as earning returnPct,
  // so selling the lot adds no rent here. A home that survived has no rebuild to wait out.
  function rentWhileRebuilding(s) {
    if (s.situation === "standing") return { months: 0, cost: 0 };
    const months = Math.max(0, s.yearsToRebuild * 12 - s.aleMonthsLeft);
    return { months, cost: s.monthlyRent * months };
  }

  function scenario(s, speedKey) {
    const g = SPEEDS[speedKey].growthPct / 100;
    const sell = 1 - s.sellingCostPct / 100;
    const r = s.returnPct / 100;
    const N = s.sellInYears;
    const codeBoost = s.situation === "standing" ? 1 : 1 + s.newCodePremiumPct / 100;
    const valueAt = (t) => s.homeValue * codeBoost * Math.pow(1 + g, t);

    const cost = s.situation === "standing" ? 0 : s.rebuildCostLeft * (1 + s.overrunPct / 100);
    const outOfPocket = Math.max(0, cost - s.insuranceLeft);
    const surplus = s.situation === "standing" ? 0 : Math.max(0, s.insuranceLeft - cost);
    const rent = rentWhileRebuilding(s).cost;

    // Path A: the "sell early" path, and when it happens.
    let a, aYear;
    if (s.situation === "lot") { a = s.lotValue * sell + s.insuranceIfSell; aYear = 0; }
    else if (s.situation === "rebuilding") {
      aYear = s.yearsToRebuild;
      a = valueAt(aYear) * sell - outOfPocket - carrying(s, aYear) - rent + surplus;
    } else { a = s.homeValue * sell; aYear = 0; }
    const aAtN = a * Math.pow(1 + r, N - aYear); // what that money is worth by year N

    // Path B: sell at year N.
    const priceN = valueAt(N);
    const b = priceN * sell - outOfPocket - carrying(s, N) - rent + surplus;

    // Path C: stay. Home value after 10 years, and what it takes to get there.
    const stayYears = 10;
    const c = { homeValue: valueAt(stayYears), putIn: outOfPocket + carrying(s, stayYears) + rent };

    // Break-even: the sale price at year N where B equals A.
    const breakEven = (aAtN + outOfPocket + carrying(s, N) + rent - surplus) / sell;
    const startValue = s.homeValue * codeBoost;
    const breakEvenGrowthPct = (Math.pow(Math.max(breakEven, 0.0001) / startValue, 1 / N) - 1) * 100;

    return { speed: speedKey, sellNow: a, sellNowYear: aYear, sellNowAtN: aAtN, sellLater: b, priceN, stay: c,
             breakEven, breakEvenGrowthPct, outOfPocket, cost, surplus, rent };
  }

  // Rebuild-or-sell-the-lot check: does the insurance money cover the rebuild?
  function lotCheck(s) {
    if (s.situation === "standing") return null;
    const cost = s.rebuildCostLeft * (1 + s.overrunPct / 100);
    const covered = cost > 0 ? Math.min(1, s.insuranceLeft / cost) : 1;
    return { cost, insurance: s.insuranceLeft, gap: Math.max(0, cost - s.insuranceLeft), coveredShare: covered };
  }

  // "What's your lot worth to a builder?" The most a builder could pay for the lot and still hit
  // their profit target: what the finished home sells for (after selling costs), minus the build
  // cost with overrun, the builder's profit, and interest on the money tied up while building.
  //   L = (net sale - build cost - profit - build cost x rate x years / 2) / (1 + rate x years)
  // (the lot price is borrowed for the whole build; the build cost, on average, for half of it).
  function builderMax(s, speedKey) {
    if (s.situation !== "lot") return null;
    const g = SPEEDS[speedKey].growthPct / 100, T = s.yearsToRebuild;
    const sale = s.homeValue * (1 + s.newCodePremiumPct / 100) * Math.pow(1 + g, T);
    const net = sale * (1 - s.sellingCostPct / 100);
    const cost = s.rebuildCostLeft * (1 + s.overrunPct / 100);
    const profit = sale * s.builderMarginPct / 100;
    const r = s.builderRatePct / 100;
    const price = (net - cost - profit - cost * r * T / 2) / (1 + r * T);
    return { price, sale, net, cost, profit, interest: price * r * T + cost * r * T / 2 };
  }

  // Family decision mode. Each person rates four priorities from 0 to 5.
  // How well each path fits a priority (0 to 1). Shown on the page so the scoring is open.
  const FIT = {
    lot:        { stay: [0, 0.3, 1],   hassle: [1, 0.2, 0.3], sooner: [1, 0.3, 0] },
    rebuilding: { stay: [0, 0.4, 1],   hassle: [0.6, 0.5, 0.7], sooner: [0.7, 0.4, 0] },
    standing:   { stay: [0, 0.5, 1],   hassle: [0.6, 0.6, 1], sooner: [1, 0.4, 0] },
  };
  const PRIORITIES = [
    { key: "money", label: "Money" },
    { key: "stay", label: "Staying in the neighborhood" },
    { key: "hassle", label: "Less hassle and stress" },
    { key: "sooner", label: "Moving on sooner" },
  ];

  function familyFit(s, sc, people) {
    // Money: each path compared at year N. Staying is valued like selling at N.
    const best = Math.max(sc.sellNowAtN, sc.sellLater, 0.0001);
    const money = [sc.sellNowAtN / best, sc.sellLater / best, sc.sellLater / best].map((v) => clamp(v, 0, 1));
    const fit = FIT[s.situation];
    const scoreFor = (w) => {
      const total = w.money + w.stay + w.hassle + w.sooner;
      if (!total) return [0, 0, 0];
      return [0, 1, 2].map((i) => (w.money * money[i] + w.stay * fit.stay[i] + w.hassle * fit.hassle[i] + w.sooner * fit.sooner[i]) / total);
    };
    const each = (people || []).map((p) => ({ name: p.name, scores: scoreFor(p.weights) }));
    const family = [0, 1, 2].map((i) => each.length ? each.reduce((t, p) => t + p.scores[i], 0) / each.length : 0);
    const top = family.indexOf(Math.max(...family));
    return { each, family, top, money };
  }

  // ---------- Deadlines ----------
  // Dates that can force a family's hand, from California insurance law and the federal tax code,
  // for the January 7, 2025 Palisades fire. "today" is a Date. Each item: { key, date (ISO day or
  // null), when (text), title, note, kind: "yours" | "law" | "tax" }. General information only.
  const FIRE_DAY = "2025-01-07";
  function addMonths(d, n) {
    const x = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
    x.setUTCMonth(x.getUTCMonth() + n);
    return x.toISOString().slice(0, 10);
  }
  function deadlines(input, today) {
    const s = normalize(input);
    if (s.situation === "standing") return [];
    const now = today instanceof Date ? today : new Date();
    const items = [];
    items.push(s.aleMonthsLeft > 0
      ? { key: "housing", date: addMonths(now, s.aleMonthsLeft), kind: "yours", title: "Your insurance stops paying for housing",
          note: `From the ${s.aleMonthsLeft} months you entered. Check the date with your adjuster.` }
      : { key: "housing", date: null, when: "Already ended", kind: "yours", title: "Your insurance has stopped paying for housing", note: "From what you entered. The law may give you more time (below)." });
    items.push({ key: "finish", date: addMonths(now, s.yearsToRebuild * 12), kind: "yours", title: "Your rebuild is done (your estimate)",
      note: "From \"Years until the rebuild is done.\"" });
    items.push({ key: "ale-24", date: "2027-01-07", kind: "law", title: "Minimum housing coverage under California law",
      note: "At least 24 months from the fire. This is not an automatic end date: your insurer must extend up to 12 more months if rebuilding is delayed for reasons outside your control." });
    items.push({ key: "ale-36", date: "2028-01-07", kind: "law", title: "Housing coverage with the 12-month extension",
      note: "36 months from the fire. Further 6-month extensions are possible for good cause." });
    items.push({ key: "replacement", date: null, when: "Early 2028, for most", sortDate: "2028-01-31", kind: "law", title: "Collect your full replacement cost",
      note: "At least 36 months from your insurer's first payment for the house, plus 6-month extensions for good cause. If that payment came in early 2025, this falls in early 2028. Ask your insurer for your date." });
    items.push({ key: "reinvest", date: "2029-12-31", kind: "tax", title: "Reinvest insurance money for the home without tax (ask a CPA)",
      note: "4 years after the end of the year you received it. This date is for money received in 2025; money received in 2026 has until Dec 31, 2030." });
    items.push({ key: "exclusion", date: null, when: "When you sell", sortDate: "9999-12-31", kind: "tax", title: "Tax-free gain on your home: up to $250K, or $500K for a married couple (ask a CPA)",
      note: "Applies to a home you owned and lived in 2 of the last 5 years. Ask how it covers the insurance payout and a later sale of the lot." });
    const key = (x) => x.date || x.sortDate || "0000";
    return items.sort((a, b) => key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : 0);
  }

  function run(input) {
    const s = normalize(input);
    const scenarios = {};
    for (const k of Object.keys(SPEEDS)) scenarios[k] = scenario(s, k);
    const builder = s.situation === "lot"
      ? { chosen: builderMax(s, s.speed), slow: builderMax(s, "slow"), fast: builderMax(s, "fast") } : null;
    return { inputs: s, chosen: scenarios[s.speed], scenarios, lotCheck: lotCheck(s), builder, rent: rentWhileRebuilding(s), paths: SITUATIONS[s.situation].paths };
  }

  // Points for the projection chart: rebuilt home value by year, for each speed.
  function projection(s, speedKey, years) {
    const g = SPEEDS[speedKey].growthPct / 100;
    const codeBoost = s.situation === "standing" ? 1 : 1 + s.newCodePremiumPct / 100;
    return years.map((t) => s.homeValue * codeBoost * Math.pow(1 + g, t));
  }

  // "$2.26M", "$950K"
  function money(v) {
    const sign = v < 0 ? "-" : "";
    const a = Math.abs(v);
    if (a >= 1) return sign + "$" + a.toFixed(2) + "M";
    return sign + "$" + Math.round(a * 1000) + "K";
  }

  // Reads what someone typed in a box. Dollar boxes accept "2,400,000", "$2.4M", "2.4 million",
  // "750K", "750 thousand", and short forms: "2.4" means $2.4M and "750" means $750K (no home or
  // lot here costs $2.40 or $750). "1,8 mil" (comma as decimal point) means $1.8M. Monthly boxes
  // accept "$9,000/mo" or "5.5K"; "5.5" means $5,500. Returns millions for dollar and monthly
  // boxes, a plain number otherwise, or null if it can't be read.
  function parseAmount(kind, text) {
    let t = String(text == null ? "" : text).trim().toLowerCase();
    t = t.replace(/\s*(\/\s*(mo|month)|per\s*month|a\s*month|monthly)\.?$/, "");
    if (/^\$?\s*\d+,\d{1,2}(?!\d)/.test(t) && (t.match(/,/g) || []).length === 1) t = t.replace(",", ".");
    t = t.replace(/[$,%\s]/g, "");
    const m = t.match(/^(\d*\.?\d+)(m|mm|mil|million|k|thousand)?$/);
    if (!m) return null;
    let n = Number(m[1]);
    if (!Number.isFinite(n)) return null;
    if (kind === "dollars") {
      if (m[2] && m[2][0] === "m") return n;
      if (m[2]) return n / 1e3;
      if (n < 100) return n;          // "2.4" -> $2.4M
      if (n < 10000) return n / 1e3;  // "750" -> $750K
      return n / 1e6;
    }
    if (kind === "monthly") {
      if (m[2] && m[2][0] === "m") return n;
      if (m[2]) return n / 1e3;
      return n < 100 ? n / 1e3 : n / 1e6; // "5.5" -> $5,500 a month
    }
    return m[2] ? null : n;
  }

  // Reasons not to ask the AI yet: boxes left blank after "Use my own numbers", or text the
  // page couldn't read. Either way the summary would describe numbers that aren't theirs.
  function summaryBlocker(blanks, unreadable) {
    if (unreadable && unreadable.size) return "One of your boxes has something we couldn't read (it's marked in red). Fix it first, or the summary would use the old number.";
    if (blanks && blanks.size) return "Fill in the highlighted boxes first. Otherwise the summary would describe our example numbers, not yours.";
    return null;
  }

  // ---------- When will a rebuild finish? ----------
  // Uses the neighborhood curves in /market-data/rebuild-timing.json (log-normal fits of
  // permit-to-certificate times). Nothing about the family's home leaves the browser.
  function normCdf(z) { // Abramowitz-Stegun 7.1.26, good to ~1e-7
    const x = Math.abs(z) / Math.SQRT2, t = 1 / (1 + 0.3275911 * x);
    const y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x);
    return z >= 0 ? 0.5 * (1 + y) : 0.5 * (1 - y);
  }
  function normInv(p) { // Acklam's approximation
    const a = [-39.69683028665376, 220.9460984245205, -275.9285104469687, 138.357751867269, -30.66479806614716, 2.506628277459239];
    const b = [-54.47609879822406, 161.5858368580409, -155.6989798598866, 66.80131188771972, -13.28068155288572];
    const c = [-0.007784894002430293, -0.3223964580411365, -2.400758277161838, -2.549732539343734, 4.374664141464968, 2.938163982698783];
    const d = [0.007784695709041462, 0.3224671290700398, 2.445134137142996, 3.754408661907416];
    p = clamp(p, 1e-9, 1 - 1e-9);
    if (p < 0.02425) { const q = Math.sqrt(-2 * Math.log(p)); return (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1); }
    if (p > 1 - 0.02425) { const q = Math.sqrt(-2 * Math.log(1 - p)); return -(((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1); }
    const q = p - 0.5, r = q * q;
    return (((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q / (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1);
  }
  const DAY = 86400000;
  // Days from the permit until a share `q` of homes like this one are finished, given the
  // home is still unfinished `elapsed` days after its permit.
  function finishDays(curve, elapsed, q) {
    const mu = Math.log(curve.median_days), sg = curve.sigma;
    const sNow = elapsed > 0 ? 1 - normCdf((Math.log(elapsed) - mu) / sg) : 1;
    return Math.exp(mu + sg * normInv(1 - sNow * (1 - q)));
  }
  // permitYear/permitMonth: when the permit was (or is expected to be) issued. size: small,
  // medium, large or "all". today: a Date. Returns months from today, for each case.
  function rebuildEstimate(timing, permitYear, permitMonth, size, today) {
    if (!timing || !timing.faster || !timing.slower) return null;
    const y = Number(permitYear), m = Number(permitMonth);
    if (!Number.isInteger(y) || !Number.isInteger(m) || m < 1 || m > 12 || y < 2025 || y > 2032) return null;
    const permit = Date.UTC(y, m - 1, 15);
    const now = today instanceof Date ? today.getTime() : Date.now();
    const elapsed = (now - permit) / DAY; // negative when the permit isn't issued yet
    const sizes = timing.faster.by_size || {};
    const fast = Object.prototype.hasOwnProperty.call(sizes, size) ? sizes[size] : timing.faster.all;
    const one = (curve) => {
      const months = (q) => Math.max(0, (finishDays(curve, Math.max(0, elapsed), q) - elapsed) / 30.44);
      const r = { low: months(0.1), likely: months(0.5), high: months(0.9) };
      r.years = Math.min(LIMITS.yearsToRebuild[1], Math.max(LIMITS.yearsToRebuild[0], Math.round(r.likely / 12)));
      return r;
    };
    return { monthsSincePermit: elapsed / 30.44, faster: one(fast), slower: one(timing.slower) };
  }

  // Rounded copy for the AI summary: no more detail than it needs.
  function roundedForSummary(result) {
    const s = result.inputs, c = result.chosen;
    const r = (v) => Math.round(v * 20) / 20; // nearest $50K
    return {
      situation: s.situation, speed: s.speed, sellInYears: s.sellInYears,
      sellNow: r(c.sellNow), sellNowAtN: r(c.sellNowAtN), insuranceIfSell: r(s.insuranceIfSell), sellLater: r(c.sellLater), priceN: r(c.priceN), breakEven: r(c.breakEven),
      breakEvenGrowthPct: Math.round(c.breakEvenGrowthPct * 10) / 10,
      homeValue: r(s.homeValue), outOfPocket: r(c.outOfPocket),
      slowSellLater: r(result.scenarios.slow.sellLater), fastSellLater: r(result.scenarios.fast.sellLater),
      overrunPct: s.overrunPct, premiumGrowthPct: s.premiumGrowthPct, returnPct: s.returnPct,
    };
  }

  const api = { SPEEDS, SITUATIONS, DEFAULTS, LIMITS, PRIORITIES, FIT, normalize, carrying, scenario, lotCheck,
                familyFit, run, projection, builderMax, money, rentWhileRebuilding, deadlines, roundedForSummary, parseAmount, summaryBlocker, rebuildEstimate, normCdf, normInv };
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.HomewardCalc = api;
})(typeof window !== "undefined" ? window : globalThis);
