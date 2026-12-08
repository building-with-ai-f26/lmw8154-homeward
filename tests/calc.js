// Checks the calculator math against numbers worked out by hand. Free and instant.
// Run it with: npm test
const C = require("../public/calc.js");

let failures = 0;
function near(name, got, want, tol = 0.001) {
  const ok = Math.abs(got - want) <= tol;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok ? "" : `  -> got ${got}, want ${want}`}`);
  if (!ok) failures++;
}
function check(name, ok, detail = "") {
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok ? "" : "  -> " + detail}`);
  if (!ok) failures++;
}

// 1. Burned lot, example numbers, typical recovery (all in $ millions).
//    Sell lot now: 2.4 x 0.94 = 2.256. Grown at 4% for 3 years: 2.256 x 1.124864 = 2.53769
//    Rebuild cost with 10% overrun: 1.98. Out of pocket after 0.9 insurance: 1.08
//    Carrying 3 years: 0.0055x36 = 0.198, plus insurance 0.048 x (1 + 1.15 + 1.3225) = 0.16668 -> 0.36468
//    Rebuilt value in 3 years at +3%: 4.6 x 1.092727 = 5.026544; net of 6% selling = 4.724951
//    Rebuild then sell: 4.724951 - 1.08 - 0.36468 = 3.280271
//    Break-even price: (2.53769 + 1.08 + 0.36468) / 0.94 = 4.236567
let r = C.run({ monthlyRent: 0 });
near("lot: sell the lot now", r.chosen.sellNow, 2.256);
near("lot: sell-now money grown to year 3", r.chosen.sellNowAtN, 2.537693);
near("lot: carrying costs for 3 years", C.carrying(r.inputs, 3), 0.36468);
near("lot: out of pocket after insurance", r.chosen.outOfPocket, 1.08);
near("lot: rebuild, then sell in year 3", r.chosen.sellLater, 3.280271);
near("lot: break-even sale price", r.chosen.breakEven, 4.236567);
near("lot: break-even growth per year (%)", r.chosen.breakEvenGrowthPct, -2.707, 0.01);
check("lot: slow < typical < fast for selling later",
  r.scenarios.slow.sellLater < r.scenarios.typical.sellLater && r.scenarios.typical.sellLater < r.scenarios.fast.sellLater);
near("lot check: insurance covers 0.9 / 1.98 of the rebuild", r.lotCheck.coveredShare, 0.454545);
near("lot check: gap", r.lotCheck.gap, 1.08);

// 2. Home survived: worth 3.0 today, typical recovery, sell in 3 years.
//    Sell now: 2.82, grown to year 3: 3.172116. Hold: 3 x 1.092727 x 0.94 - 0.36468 = 2.71681
//    Break-even: (3.172116 + 0.36468) / 0.94 = 3.762549
r = C.run({ situation: "standing", homeValue: 3.0 });
near("standing: sell now", r.chosen.sellNow, 2.82);
near("standing: hold, then sell", r.chosen.sellLater, 2.71681);
near("standing: break-even sale price", r.chosen.breakEven, 3.762549);
check("standing: no rebuild-or-sell check", r.lotCheck === null);

// 3. Rebuilding: finishes in 2 years. Selling later must come after the rebuild.
r = C.run({ situation: "rebuilding", yearsToRebuild: 2, sellInYears: 1 });
check("rebuilding: sell-later year pushed past the rebuild", r.inputs.sellInYears === 3, `got ${r.inputs.sellInYears}`);
check("rebuilding: sell-when-finished happens at year 2", r.chosen.sellNowYear === 2);

// 4. Bad input never breaks the math.
r = C.run({ situation: "castle", speed: "warp", homeValue: "abc", sellingCostPct: 500, lotValue: -3 });
check("garbage situation falls back to burned lot", r.inputs.situation === "lot");
check("garbage speed falls back to typical", r.inputs.speed === "typical");
check("non-number falls back to the example", r.inputs.homeValue === C.DEFAULTS.homeValue);
check("out-of-range percent is capped", r.inputs.sellingCostPct === 15);
check("negative value is raised to 0", r.inputs.lotValue === 0);
check("results are finite numbers", [r.chosen.sellNow, r.chosen.sellLater, r.chosen.breakEven].every(Number.isFinite));

r = C.run(JSON.parse('{"__proto__": {"polluted": true}, "situation": "standing", "evil": 1}'));
check("odd keys in a shared link are ignored", r.inputs.polluted === undefined && r.inputs.evil === undefined && ({}).polluted === undefined && r.inputs.situation === "standing");

// 4b. Typing amounts in different ways (dollar boxes are in $ millions).
const P = C.parseAmount;
near("'2,400,000' -> 2.4", P("dollars", "2,400,000"), 2.4);
near("'$2.4M' -> 2.4", P("dollars", "$2.4M"), 2.4);
near("'2.4 million' -> 2.4", P("dollars", "2.4 million"), 2.4);
near("'750K' -> 0.75", P("dollars", "750K"), 0.75);
near("'5,500' monthly -> 0.0055", P("monthly", "5,500"), 0.0055);
near("'6%' -> 6", P("percent", "6%"), 6);
check("'abc' is rejected", P("dollars", "abc") === null);
check("empty box is rejected", P("dollars", "") === null);
check("'2.4M' in a years box is rejected", P("years", "2.4M") === null);
near("'2.4' in a dollar box means $2.4M, not $2.40", P("dollars", "2.4"), 2.4);
near("'750' in a dollar box means $750K", P("dollars", "750"), 0.75);
near("'1,8 mil' (comma as decimal point) -> 1.8", P("dollars", "1,8 mil"), 1.8);
near("'1,800,000' still -> 1.8", P("dollars", "1,800,000"), 1.8);
near("'$9,000/mo' monthly -> 0.009", P("monthly", "$9,000/mo"), 0.009);
near("'5.5' monthly means $5,500", P("monthly", "5.5"), 0.0055);
near("'$5.2 million' -> 5.2", P("dollars", "$5.2 million"), 5.2);
check("blank boxes block the AI summary", typeof C.summaryBlocker(new Set(["lotValue"]), new Set()) === "string");
check("unreadable boxes block the AI summary", typeof C.summaryBlocker(new Set(), new Set(["monthlyCarry"])) === "string");
check("nothing blank or unreadable -> summary allowed", C.summaryBlocker(new Set(), new Set()) === null);

// Rent while out of the home: only the rebuild months insurance doesn't cover.
//   Example: 2-year rebuild = 24 months, insurance pays 13 more -> 11 months x $12K = 0.132
r = C.run({});
near("rent: 11 uncovered months x $12K", r.rent.cost, 0.132);
near("rent: lowers rebuild-then-sell by the same amount", r.chosen.sellLater, 3.280271 - 0.132);
near("rent: raises the break-even by rent / 0.94", r.chosen.breakEven, 4.236567 + 0.132 / 0.94);
check("rent: none when insurance covers the whole rebuild", C.run({ aleMonthsLeft: 30 }).rent.cost === 0);
check("rent: none when the home survived", C.run({ situation: "standing" }).rent.cost === 0);
const rb0 = C.run({ situation: "rebuilding", monthlyRent: 0 }), rb1 = C.run({ situation: "rebuilding" });
near("rent: rebuilding pays it on both paths", rb0.chosen.sellNow - rb1.chosen.sellNow, rb0.chosen.sellLater - rb1.chosen.sellLater);

// Deadlines (fixed "today" so the dates don't move).
const D = C.deadlines({}, new Date(Date.UTC(2026, 11, 7)));
check("deadlines: housing ends 13 months out", D.find((d) => d.key === "housing").date === "2028-01-07");
check("deadlines: law minimum is Jan 7, 2027", D.find((d) => d.key === "ale-24").date === "2027-01-07");
check("deadlines: sorted by date", D.map((d) => d.date || d.sortDate).filter(Boolean).every((v, i, a) => !i || a[i - 1] <= v));
check("deadlines: none for a home that survived", C.deadlines({ situation: "standing" }).length === 0);

// 5. Family decision mode.
r = C.run({});
const onlyStay = C.familyFit(r.inputs, r.chosen, [{ name: "A", weights: { money: 0, stay: 5, hassle: 0, sooner: 0 } }]);
check("someone who only wants to stay -> 'Rebuild and stay' fits best", onlyStay.top === 2);
const onlySooner = C.familyFit(r.inputs, r.chosen, [{ name: "B", weights: { money: 0, stay: 0, hassle: 0, sooner: 5 } }]);
check("someone who only wants to move on -> 'Sell the lot now' fits best", onlySooner.top === 0);
const noWeights = C.familyFit(r.inputs, r.chosen, [{ name: "C", weights: { money: 0, stay: 0, hassle: 0, sooner: 0 } }]);
check("all-zero ratings don't crash", noWeights.family.every(Number.isFinite));

// 6. The AI summary only gets rounded, non-identifying numbers.
const sent = C.roundedForSummary(C.run({}));
const keys = Object.keys(sent).sort().join(",");
check("summary payload has only the expected fields",
  keys === "breakEven,breakEvenGrowthPct,fastSellLater,homeValue,insuranceIfSell,outOfPocket,overrunPct,premiumGrowthPct,priceN,returnPct,sellInYears,sellLater,sellNow,sellNowAtN,situation,slowSellLater,speed", keys);
check("summary payload is rounded to $50K", Math.abs(sent.sellLater * 20 - Math.round(sent.sellLater * 20)) < 1e-9);

// 7. "When will my rebuild finish?" (log-normal curve, median 600 days, spread 0.4)
near("normal curve: 90th percentile point", C.normInv(0.9), 1.28155, 0.0005);
near("normal curve: area left of 1.28155", C.normCdf(1.28155), 0.9, 0.0005);
const T = { faster: { all: { median_days: 600, sigma: 0.4 }, by_size: { small: { median_days: 400, sigma: 0.4 } } }, slower: { median_days: 1000, sigma: 0.7 } };
const day0 = new Date(Date.UTC(2026, 0, 15)); // permit issued the same day
const e0 = C.rebuildEstimate(T, 2026, 1, "all", day0);
near("permit issued today: likely finish = median, 600 days", e0.faster.likely, 600 / 30.44, 0.01);
near("permit issued today: early end = 600 x e^(0.4 x -1.28155) = 359.3 days", e0.faster.low, 359.3 / 30.44, 0.02);
check("permit issued today: rounds to 2 years for the calculator", e0.faster.years === 2, e0.faster.years);
const later = new Date(Date.UTC(2026, 0, 15) + 600 * 86400000); // still not finished 600 days in
const e1 = C.rebuildEstimate(T, 2026, 1, "all", later);
near("unfinished at the median: half of what's left done in 600 x e^(0.4 x 0.6745) - 600 = 185.8 days", e1.faster.likely, 185.8 / 30.44, 0.03);
const e2 = C.rebuildEstimate(T, 2026, 7, "all", day0); // permit expected in 181 days
near("permit not issued yet: wait for it, then the median", e2.faster.likely, (600 + 181) / 30.44, 0.01);
check("a size with its own curve uses it", Math.abs(C.rebuildEstimate(T, 2026, 1, "small", day0).faster.likely - 400 / 30.44) < 0.01);
check("an unknown size falls back to all homes", Math.abs(C.rebuildEstimate(T, 2026, 1, "__proto__", day0).faster.likely - 600 / 30.44) < 0.01);
check("slower case is slower", e0.slower.likely > e0.faster.likely);
check("bad month or year -> no estimate", C.rebuildEstimate(T, 2026, 13, "all", day0) === null && C.rebuildEstimate(T, "", 3, "all", day0) === null && C.rebuildEstimate(T, 1999, 3, "all", day0) === null);
check("years for the calculator stay between 1 and 6", [e0, e1, e2].every((e) => e.faster.years >= 1 && e.slower.years <= 6));

// 8. "What's your lot worth to a builder?" with the example numbers, worked by hand:
//   typical (+3%), 2-year build: sale = 4.6 x 1.03^2 = 4.88014; net of 6% = 4.587332
//   build cost 1.8 x 1.10 = 1.98; profit 15% x 4.88014 = 0.732021; rate 8% x 2 years = 0.16
//   L = (4.587332 - 1.98 - 0.732021 - 1.98 x 0.16 / 2) / 1.16 = 1.716911 / 1.16 = 1.480096
const B = C.run({ situation: "lot", speed: "typical" }).builder;
near("builder's max lot price, typical: 1.480096", B.chosen.price, 1.480096);
check("slower recovery -> builder pays less; faster -> more", B.slow.price < B.chosen.price && B.chosen.price < B.fast.price);
near("higher profit target lowers the price: 20% -> 1.480096 - 0.05 x 4.88014 / 1.16", C.run({ situation: "lot", builderMarginPct: 20 }).builder.chosen.price, 1.480096 - 0.05 * 4.88014 / 1.16);
check("only for burned lots", C.run({ situation: "rebuilding" }).builder === null && C.run({ situation: "standing" }).builder === null);
check("builder settings are clamped", C.normalize({ builderMarginPct: 99, builderRatePct: -5 }).builderMarginPct === 30 && C.normalize({ builderRatePct: -5 }).builderRatePct === 3);

console.log(failures ? `\n${failures} calculator check(s) failed.` : "\nAll calculator checks passed.");
process.exit(failures ? 1 : 0);
