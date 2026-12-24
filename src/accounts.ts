/** The lines LedgerLens reads, the names they go by in published accounts, and the CSV importer. */

export const LINES = [
  { key: "revenue", label: "Revenue from operations", group: "Profit and loss", aliases: ["revenue", "sales", "net sales", "total revenue", "turnover"] },
  { key: "cogs", label: "Cost of goods sold", group: "Profit and loss", aliases: ["cogs", "cost of sales", "cost of revenue", "cost of materials consumed"] },
  { key: "sga", label: "Selling and admin expenses", group: "Profit and loss", aliases: ["sg&a", "sga", "other expenses", "selling general and administrative", "operating expenses"] },
  { key: "depreciation", label: "Depreciation and amortisation", group: "Profit and loss", aliases: ["depreciation", "depreciation and amortization", "depreciation and amortisation expense"] },
  { key: "interest", label: "Finance costs", group: "Profit and loss", aliases: ["interest", "interest expense", "finance cost"] },
  { key: "tax", label: "Tax expense", group: "Profit and loss", aliases: ["tax", "income tax", "income tax expense", "total tax expense"] },
  { key: "netIncome", label: "Profit after tax", group: "Profit and loss", total: true, aliases: ["net income", "net profit", "pat", "profit for the year", "profit for the period"] },
  { key: "cash", label: "Cash and bank balances", group: "Balance sheet", aliases: ["cash", "cash and cash equivalents"] },
  { key: "receivables", label: "Trade receivables", group: "Balance sheet", aliases: ["receivables", "debtors", "accounts receivable", "sundry debtors"] },
  { key: "inventory", label: "Inventories", group: "Balance sheet", aliases: ["inventory", "stock", "stock in trade"] },
  { key: "currentAssets", label: "Total current assets", group: "Balance sheet", total: true, aliases: ["current assets"] },
  { key: "ppe", label: "Property, plant and equipment", group: "Balance sheet", aliases: ["ppe", "fixed assets", "net block", "tangible assets"] },
  { key: "totalAssets", label: "Total assets", group: "Balance sheet", total: true, aliases: ["assets"] },
  { key: "payables", label: "Trade payables", group: "Balance sheet", aliases: ["payables", "creditors", "accounts payable", "sundry creditors"] },
  { key: "currentLiabilities", label: "Total current liabilities", group: "Balance sheet", total: true, aliases: ["current liabilities"] },
  { key: "longTermDebt", label: "Long-term borrowings", group: "Balance sheet", aliases: ["long term debt", "long-term debt", "non-current borrowings", "long term borrowings"] },
  { key: "totalLiabilities", label: "Total liabilities", group: "Balance sheet", total: true, aliases: ["liabilities"] },
  { key: "retained", label: "Reserves and surplus", group: "Balance sheet", aliases: ["retained earnings", "other equity", "reserves"] },
  { key: "equity", label: "Shareholders’ funds", group: "Balance sheet", total: true, aliases: ["equity", "total equity", "shareholders funds", "shareholders equity", "net worth"] },
  { key: "cfo", label: "Cash from operations", group: "Cash flow and shares", aliases: ["cfo", "cash flow from operating activities", "operating cash flow", "net cash from operating activities"] },
  { key: "capex", label: "Capital expenditure", group: "Cash flow and shares", aliases: ["capex", "purchase of fixed assets", "purchase of property plant and equipment"] },
  { key: "shares", label: "Shares outstanding", group: "Cash flow and shares", aliases: ["shares", "number of shares", "equity shares outstanding"] },
] as const;

export type Key = (typeof LINES)[number]["key"];
export type Year = Record<Key, number>;
export interface Accounts { name: string; years: string[]; data: Year[] }

export const LABEL = Object.fromEntries(LINES.map((l) => [l.key, l.label])) as Record<Key, string>;

const tidy = (s: string) => s.toLowerCase().replace(/[’'.,()]/g, "").replace(/\s+/g, " ").trim();
const LOOKUP = new Map<string, Key>(LINES.flatMap((l) => [[tidy(l.label), l.key], [tidy(l.key), l.key], ...l.aliases.map((a) => [tidy(a), l.key])] as [string, Key][]));

/** Splits one CSV row, honouring quotes so "1,23,456" stays a single number. */
export function splitRow(row: string, sep: string): string[] {
  const out: string[] = [];
  let cell = "";
  let quoted = false;
  for (const ch of row) {
    if (ch === '"') quoted = !quoted;
    else if (ch === sep && !quoted) { out.push(cell.trim()); cell = ""; }
    else cell += ch;
  }
  out.push(cell.trim());
  return out;
}

/** Accountants write losses in brackets: (1,204) means −1204. */
export function readNumber(s: string): number {
  const t = s.replace(/[₹,\s]/g, "").replace(/^\((.*)\)$/, "-$1").replace(/−/g, "-");
  return t === "" || t === "-" ? NaN : Number(t);
}

export function parseAccounts(csv: string, name = "Your company"): Accounts {
  const rows = csv.replace(/^\uFEFF/, "").split(/\r?\n/).filter((r) => r.trim());
  if (rows.length < 2) throw new Error("Add a header row with years, then one row per line item.");
  const sep = rows[0].includes("\t") ? "\t" : ",";
  const years = splitRow(rows[0], sep).slice(1).filter(Boolean);
  if (years.length < 2) throw new Error("At least two years are needed, because most checks compare one year with the last.");
  if (years.length > 6) throw new Error("Use six years or fewer.");
  const found = new Map<Key, number[]>();
  rows.slice(1).forEach((row, i) => {
    const [label, ...cells] = splitRow(row, sep);
    const key = LOOKUP.get(tidy(label));
    if (!key || found.has(key)) return;
    const nums = years.map((_, c) => readNumber(cells[c] ?? ""));
    const bad = nums.findIndex((n) => !Number.isFinite(n));
    if (bad >= 0) throw new Error(`Row ${i + 2} (${label}): the ${years[bad]} value is missing or is not a number.`);
    found.set(key, nums);
  });
  const missing = LINES.filter((l) => !found.has(l.key)).map((l) => l.label);
  if (missing.length) throw new Error(`Missing ${missing.length === 1 ? "line" : "lines"}: ${missing.join(", ")}.`);
  let data = years.map((_, c) => Object.fromEntries(LINES.map((l) => [l.key, found.get(l.key)![c]])) as Year);
  const yearNo = (y: string) => Number(y.match(/\d{2,4}/g)?.at(-1) ?? NaN);
  const order = [...years];
  if (yearNo(order[0]) > yearNo(order[order.length - 1])) { order.reverse(); data = [...data].reverse(); }
  return { name, years: order, data };
}

export function toCsv(a: Accounts): string {
  return [["Line", ...a.years].join(","), ...LINES.map((l) => [l.label.includes(",") ? `"${l.label}"` : l.label, ...a.data.map((y) => y[l.key])].join(","))].join("\n");
}

/** Arithmetic a set of accounts has to satisfy. Returns plain-language problems, empty when everything ties. */
export function integrity(a: Accounts): string[] {
  const out: string[] = [];
  a.data.forEach((y, i) => {
    const gap = y.totalAssets - y.totalLiabilities - y.equity;
    if (Math.abs(gap) > Math.max(1, Math.abs(y.totalAssets) * 0.005)) out.push(`${a.years[i]}: assets and liabilities plus equity differ by ${Math.round(gap).toLocaleString("en-IN")}.`);
    if (y.currentAssets > y.totalAssets) out.push(`${a.years[i]}: current assets are larger than total assets.`);
    if (y.currentAssets + 0.5 < y.cash + y.receivables + y.inventory) out.push(`${a.years[i]}: cash, receivables and inventories add up to more than current assets.`);
    if (y.currentLiabilities + y.longTermDebt > y.totalLiabilities + 0.5) out.push(`${a.years[i]}: current liabilities and long-term borrowings add up to more than total liabilities.`);
  });
  return out;
}

/** An invented manufacturer whose profit grows while its cash does not. Figures in ₹ lakh. */
export const EXAMPLE: Accounts = parseAccounts(`Line,FY24,FY25,FY26
Revenue,18400,21160,25180
COGS,11224,13120,15990
SGA,3680,4020,4410
Depreciation,790,830,805
Interest,410,520,760
Tax,574,667,804
Net income,1722,2003,2411
Cash,1420,1180,640
Receivables,2760,3890,6240
Inventory,2240,2980,4310
Current assets,6900,8540,11790
PPE,7300,7650,8020
Total assets,15100,17280,21240
Payables,1780,1990,2230
Current liabilities,3650,4480,6720
Long term debt,3100,3650,4050
Total liabilities,7250,8630,11480
Reserves,6850,7650,8760
Equity,7850,8650,9760
CFO,2350,1610,420
Capex,900,1180,1240
Shares,1000,1000,1000`, "Kaveri Components (made-up example)");
