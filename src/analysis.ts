import type { Accounts, Key, Year } from "./accounts";

/** Every figure carries the lines it came from, so the interface can point back at them. */
export interface Metric { id: string; label: string; formula: string; uses: Key[]; values: (number | null)[]; unit: "pct" | "x" | "days" | "num"; better: "up" | "down" | null }
export interface Finding { tone: "good" | "bad" | "note"; title: string; detail: string; uses: Key[] }
export interface Test { label: string; pass: boolean; uses: Key[] }

const div = (a: number, b: number): number | null => (b === 0 || !Number.isFinite(a / b) ? null : a / b);
/** Profit before interest and tax, rebuilt from the bottom up so it always ties to reported profit. */
export const ebit = (y: Year) => y.netIncome + y.tax + y.interest;

export function metrics(a: Accounts): Metric[] {
  const m = (id: string, label: string, formula: string, uses: Key[], unit: Metric["unit"], better: Metric["better"], f: (y: Year) => number | null): Metric =>
    ({ id, label, formula, uses, unit, better, values: a.data.map(f) });
  return [
    m("gross", "Gross margin", "(Revenue − Cost of goods) ÷ Revenue", ["revenue", "cogs"], "pct", "up", (y) => div(y.revenue - y.cogs, y.revenue)),
    m("ebitm", "Operating margin", "(Profit + Tax + Finance costs) ÷ Revenue", ["netIncome", "tax", "interest", "revenue"], "pct", "up", (y) => div(ebit(y), y.revenue)),
    m("roe", "Return on equity", "Profit ÷ Shareholders’ funds", ["netIncome", "equity"], "pct", "up", (y) => div(y.netIncome, y.equity)),
    m("roa", "Return on assets", "Profit ÷ Total assets", ["netIncome", "totalAssets"], "pct", "up", (y) => div(y.netIncome, y.totalAssets)),
    m("conv", "Cash behind each ₹1 of profit", "Cash from operations ÷ Profit", ["cfo", "netIncome"], "x", "up", (y) => (y.netIncome > 0 ? div(y.cfo, y.netIncome) : null)),
    m("fcf", "Free cash flow margin", "(Cash from operations − Capex) ÷ Revenue", ["cfo", "capex", "revenue"], "pct", "up", (y) => div(y.cfo - y.capex, y.revenue)),
    m("dso", "Days to collect from customers", "Receivables ÷ Revenue × 365", ["receivables", "revenue"], "days", "down", (y) => { const v = div(y.receivables, y.revenue); return v === null ? null : v * 365; }),
    m("dio", "Days stock is held", "Inventories ÷ Cost of goods × 365", ["inventory", "cogs"], "days", "down", (y) => { const v = div(y.inventory, y.cogs); return v === null ? null : v * 365; }),
    m("dpo", "Days to pay suppliers", "Payables ÷ Cost of goods × 365", ["payables", "cogs"], "days", null, (y) => { const v = div(y.payables, y.cogs); return v === null ? null : v * 365; }),
    m("current", "Current ratio", "Current assets ÷ Current liabilities", ["currentAssets", "currentLiabilities"], "x", "up", (y) => div(y.currentAssets, y.currentLiabilities)),
    m("lev", "Assets per ₹1 of equity", "Total assets ÷ Shareholders’ funds", ["totalAssets", "equity"], "x", "down", (y) => div(y.totalAssets, y.equity)),
    m("cover", "Interest cover", "(Profit + Tax + Finance costs) ÷ Finance costs", ["netIncome", "tax", "interest"], "x", "up", (y) => div(ebit(y), y.interest)),
  ];
}

export interface DuPont { parts: { id: string; label: string; before: number; after: number; effect: number; uses: Key[] }[]; before: number; after: number }

/** Splits the change in return on equity into five causes. Log weights make the effects add up exactly. */
export function duPont(p: Year, c: Year): DuPont | null {
  const f = (y: Year) => [
    div(y.netIncome, y.netIncome + y.tax), div(y.netIncome + y.tax, ebit(y)), div(ebit(y), y.revenue), div(y.revenue, y.totalAssets), div(y.totalAssets, y.equity),
  ];
  const a = f(p);
  const b = f(c);
  if ([...a, ...b].some((v) => v === null || v <= 0)) return null;
  const before = p.netIncome / p.equity;
  const after = c.netIncome / c.equity;
  const flat = Math.abs(Math.log(after / before)) < 1e-12;
  const k = flat ? before : (after - before) / Math.log(after / before);
  const meta: [string, string, Key[]][] = [
    ["tax", "Tax", ["tax", "netIncome"]], ["int", "Interest", ["interest"]], ["margin", "Operating margin", ["revenue", "cogs", "sga", "depreciation"]], ["turn", "Sales per ₹1 of assets", ["revenue", "totalAssets"]], ["lev", "Borrowed money", ["totalAssets", "equity"]],
  ];
  return { before, after, parts: meta.map(([id, label, uses], i) => ({ id, label, uses, before: a[i]!, after: b[i]!, effect: k * Math.log(b[i]! / a[i]!) })) };
}

/** Piotroski F-score: nine yes-or-no tests of whether the business got stronger. */
export function piotroski(p: Year, c: Year): Test[] {
  const roa = (y: Year) => y.netIncome / y.totalAssets;
  return [
    { label: "Made a profit", pass: c.netIncome > 0, uses: ["netIncome"] },
    { label: "Operations brought in cash", pass: c.cfo > 0, uses: ["cfo"] },
    { label: "Return on assets rose", pass: roa(c) > roa(p), uses: ["netIncome", "totalAssets"] },
    { label: "Cash from operations beat profit", pass: c.cfo > c.netIncome, uses: ["cfo", "netIncome"] },
    { label: "Long-term debt fell against assets", pass: c.longTermDebt / c.totalAssets < p.longTermDebt / p.totalAssets, uses: ["longTermDebt", "totalAssets"] },
    { label: "Current ratio improved", pass: c.currentAssets / c.currentLiabilities > p.currentAssets / p.currentLiabilities, uses: ["currentAssets", "currentLiabilities"] },
    { label: "No new shares issued", pass: c.shares <= p.shares, uses: ["shares"] },
    { label: "Gross margin rose", pass: (c.revenue - c.cogs) / c.revenue > (p.revenue - p.cogs) / p.revenue, uses: ["revenue", "cogs"] },
    { label: "Sales per ₹1 of assets rose", pass: c.revenue / c.totalAssets > p.revenue / p.totalAssets, uses: ["revenue", "totalAssets"] },
  ];
}

/** Altman Z″, the version for private and non-manufacturing firms: below 1.1 is distress, above 2.6 is safe. */
export const altman = (y: Year): number | null => {
  const t = [div(y.currentAssets - y.currentLiabilities, y.totalAssets), div(y.retained, y.totalAssets), div(ebit(y), y.totalAssets), div(y.equity, y.totalLiabilities)];
  return t.some((v) => v === null) ? null : 6.56 * t[0]! + 3.26 * t[1]! + 6.72 * t[2]! + 1.05 * t[3]!;
};

/** Beneish M-score with its eight indices. Above −1.78 suggests earnings may be managed. */
export function beneish(p: Year, c: Year): { score: number; parts: { label: string; value: number; neutral: number; weight: number; uses: Key[] }[] } | null {
  const gm = (y: Year) => (y.revenue - y.cogs) / y.revenue;
  const soft = (y: Year) => 1 - (y.currentAssets + y.ppe) / y.totalAssets;
  const dep = (y: Year) => y.depreciation / (y.depreciation + y.ppe);
  const lev = (y: Year) => (y.longTermDebt + y.currentLiabilities) / y.totalAssets;
  const parts = [
    { label: "Receivables outgrew sales", value: c.receivables / c.revenue / (p.receivables / p.revenue), neutral: 1, weight: 0.92, uses: ["receivables", "revenue"] as Key[] },
    { label: "Gross margin slipped", value: gm(p) / gm(c), neutral: 1, weight: 0.528, uses: ["revenue", "cogs"] as Key[] },
    { label: "More hard-to-value assets", value: soft(c) / soft(p), neutral: 1, weight: 0.404, uses: ["currentAssets", "ppe", "totalAssets"] as Key[] },
    { label: "Sales growth", value: c.revenue / p.revenue, neutral: 1, weight: 0.892, uses: ["revenue"] as Key[] },
    { label: "Depreciation slowed", value: dep(p) / dep(c), neutral: 1, weight: 0.115, uses: ["depreciation", "ppe"] as Key[] },
    { label: "Admin costs outgrew sales", value: c.sga / c.revenue / (p.sga / p.revenue), neutral: 1, weight: -0.172, uses: ["sga", "revenue"] as Key[] },
    { label: "Profit not backed by cash", value: (c.netIncome - c.cfo) / c.totalAssets, neutral: 0, weight: 4.679, uses: ["netIncome", "cfo", "totalAssets"] as Key[] },
    { label: "More borrowing", value: lev(c) / lev(p), neutral: 1, weight: -0.327, uses: ["longTermDebt", "currentLiabilities", "totalAssets"] as Key[] },
  ];
  if (parts.some((x) => !Number.isFinite(x.value))) return null;
  return { score: parts.reduce((s, x) => s + x.weight * x.value, -4.84), parts };
}

const p0 = (n: number) => `${(n * 100).toFixed(0)}%`;
const p1 = (n: number) => `${(n * 100).toFixed(1)}%`;

/** Plain-language findings, most serious first. Rules only, no model involved. */
export function findings(a: Accounts): Finding[] {
  const c = a.data[a.data.length - 1];
  const p = a.data[a.data.length - 2];
  const out: Finding[] = [];
  const add = (tone: Finding["tone"], title: string, detail: string, uses: Key[]) => out.push({ tone, title, detail, uses });
  const niG = p.netIncome > 0 ? c.netIncome / p.netIncome - 1 : null;
  if (niG !== null && niG > 0.03 && c.cfo < p.cfo) add("bad", `Profit rose ${p0(niG)} while cash from operations fell ${p0(1 - c.cfo / p.cfo)}`, `Only ₹${(c.cfo / c.netIncome).toFixed(2)} of cash arrived for each ₹1 of profit. Find out what is holding the rest.`, ["netIncome", "cfo"]);
  const rG = c.revenue / p.revenue - 1;
  const dG = c.receivables / p.receivables - 1;
  if (dG > rG + 0.1) add("bad", `Customers owe ${p0(dG)} more on sales that grew ${p0(rG)}`, `It now takes ${Math.round((c.receivables / c.revenue) * 365)} days to collect, up from ${Math.round((p.receivables / p.revenue) * 365)}. Either terms were loosened or some sales will be hard to collect.`, ["receivables", "revenue"]);
  const iG = c.inventory / p.inventory - 1;
  if (iG > c.cogs / p.cogs - 1 + 0.1) add("bad", `Stock grew ${p0(iG)}, faster than it is being sold`, "Ageing stock may need to be written down, which would come straight out of profit.", ["inventory", "cogs"]);
  if (c.cfo - c.capex < 0) add("bad", "The year’s investment was not covered by the year’s cash", `Capital expenditure exceeded cash from operations by ${Math.round(c.capex - c.cfo).toLocaleString("en-IN")}. Borrowing or savings filled the gap.`, ["cfo", "capex"]);
  if (c.interest > 0) {
    const cover = ebit(c) / c.interest;
    const before = p.interest > 0 ? ebit(p) / p.interest : cover;
    if (cover < 2.5) add("bad", `Interest cover is thin at ${cover.toFixed(1)} times`, "A modest fall in operating profit would leave little room to pay lenders.", ["interest", "netIncome", "tax"]);
    else if (cover < before * 0.85) add("note", `Interest cover slipped from ${before.toFixed(1)} to ${cover.toFixed(1)} times`, "Finance costs are growing faster than operating profit.", ["interest", "netIncome", "tax"]);
  }
  if (c.depreciation < p.depreciation && c.ppe > p.ppe) add("note", "Depreciation fell although fixed assets grew", "Check the notes for a change in useful lives or method. It lifts profit without any change in the business.", ["depreciation", "ppe"]);
  const gmC = (c.revenue - c.cogs) / c.revenue;
  const gmP = (p.revenue - p.cogs) / p.revenue;
  if (gmC < gmP - 0.01) add("note", `Gross margin slipped from ${p1(gmP)} to ${p1(gmC)}`, "Costs rose faster than prices.", ["revenue", "cogs"]);
  if (gmC > gmP + 0.01) add("good", `Gross margin widened from ${p1(gmP)} to ${p1(gmC)}`, "The company kept more of each sale.", ["revenue", "cogs"]);
  if (rG > 0.08) add("good", `Sales grew ${p0(rG)}`, "Growth is real only if customers pay, so read this next to receivables.", ["revenue"]);
  if (c.cfo > c.netIncome && c.netIncome > 0) add("good", "Profit is fully backed by cash", "Operations brought in more cash than reported profit.", ["cfo", "netIncome"]);
  const rank = { bad: 0, note: 1, good: 2 };
  return out.sort((x, y) => rank[x.tone] - rank[y.tone]);
}
