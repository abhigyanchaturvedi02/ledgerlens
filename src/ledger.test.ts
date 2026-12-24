import { describe, expect, it } from "vitest";
import { EXAMPLE, integrity, parseAccounts, readNumber, toCsv } from "./accounts";
import { altman, beneish, duPont, findings, metrics, piotroski } from "./analysis";
import { factSheet, unsupported, writeMemo } from "./memo";

const [, p, c] = EXAMPLE.data;

describe("import", () => {
  it("round-trips through CSV", () => expect(parseAccounts(toCsv(EXAMPLE), EXAMPLE.name)).toEqual(EXAMPLE));
  it("reads bracketed losses, rupee signs and Indian commas", () => {
    expect(readNumber("(1,204)")).toBe(-1204);
    expect(readNumber("₹ 1,23,456.5")).toBe(123456.5);
  });
  it("turns newest-first columns round", () => {
    const flipped = toCsv({ ...EXAMPLE, years: [...EXAMPLE.years].reverse(), data: [...EXAMPLE.data].reverse() });
    expect(parseAccounts(flipped, EXAMPLE.name)).toEqual(EXAMPLE);
  });
  it("lists the lines that are missing", () => expect(() => parseAccounts("Line,FY25,FY26\nRevenue,1,2")).toThrow("Missing lines: Cost of goods sold"));
  it("keeps the example's books balanced and catches books that are not", () => {
    expect(integrity(EXAMPLE)).toEqual([]);
    expect(integrity({ ...EXAMPLE, data: [{ ...c, equity: c.equity - 900 }, c, c] })[0]).toContain("differ by 900");
  });
  it("has an example whose profit and loss adds up", () => {
    for (const y of EXAMPLE.data) expect(y.revenue - y.cogs - y.sga - y.depreciation - y.interest - y.tax - y.netIncome).toBe(0);
  });
});

describe("analysis", () => {
  it("splits the change in return on equity exactly", () => {
    const d = duPont(p, c)!;
    expect(d.parts.reduce((s, x) => s + x.effect, 0)).toBeCloseTo(d.after - d.before, 12);
    expect(d.parts.reduce((s, x) => s * x.after, 1)).toBeCloseTo(d.after, 12);
  });
  it("returns no split when the company made a loss", () => expect(duPont(p, { ...c, netIncome: -5 })).toBeNull());
  it("scores nine tests", () => {
    const t = piotroski(p, c);
    expect(t).toHaveLength(9);
    expect(t.find((x) => x.label.startsWith("Cash from operations"))!.pass).toBe(false);
  });
  it("gives the published neutral M-score when nothing changes and profit equals cash", () => {
    const still = { ...c, cfo: c.netIncome };
    // Sum of the seven index weights minus 4.84.
    expect(beneish(still, still)!.score).toBeCloseTo(-4.84 + 0.92 + 0.528 + 0.404 + 0.892 + 0.115 - 0.172 - 0.327, 10);
  });
  it("computes Altman Z″ from its four ratios", () => {
    const t = 6.56 * ((c.currentAssets - c.currentLiabilities) / c.totalAssets) + 3.26 * (c.retained / c.totalAssets) + 6.72 * ((c.netIncome + c.tax + c.interest) / c.totalAssets) + 1.05 * (c.equity / c.totalLiabilities);
    expect(altman(c)).toBeCloseTo(t, 12);
  });
  it("puts the cash problem first in the example", () => expect(findings(EXAMPLE)[0].title).toContain("cash from operations fell"));
  it("never divides by zero", () => {
    const zero = Object.fromEntries(Object.keys(c).map((k) => [k, 0])) as typeof c;
    for (const m of metrics({ ...EXAMPLE, data: [zero, zero, zero] })) expect(m.values.every((v) => v === null || Number.isFinite(v))).toBe(true);
  });
});

describe("memo", () => {
  const facts = factSheet(EXAMPLE);
  it("accepts figures from the sheet, with rounding, and flags invented ones", () => {
    const dso = Math.round((c.receivables / c.revenue) * 365);
    expect(unsupported(`It takes ${dso} days to collect in FY26. Ask three questions.`, facts)).toEqual([]);
    expect(unsupported("Margins could reach 47.3% next year.", facts)).toEqual(["47.3"]);
  });
  it("sends the key only as a header and returns the text", async () => {
    let seen: RequestInit | undefined;
    const fake = (async (_: unknown, init?: RequestInit) => { seen = init; return new Response(JSON.stringify({ content: [{ type: "text", text: "Memo." }] })); }) as typeof fetch;
    expect(await writeMemo("sk-test", facts, new AbortController().signal, fake)).toBe("Memo.");
    expect(new Headers(seen!.headers).get("x-api-key")).toBe("sk-test");
    expect(String(seen!.body)).not.toContain("sk-test");
  });
  it("explains a rejected key", async () => {
    const fake = (async () => new Response("", { status: 401 })) as typeof fetch;
    await expect(writeMemo("x", facts, new AbortController().signal, fake)).rejects.toThrow("not accepted");
  });
});
