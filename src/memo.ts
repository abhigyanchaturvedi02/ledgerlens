import type { Accounts } from "./accounts";
import { altman, beneish, findings, metrics, piotroski, type Metric } from "./analysis";

/**
 * Optional written memo from Claude, using the reader's own API key.
 * The model never sees raw statements, only figures already worked out here, and every number it writes is checked against them.
 */

export const show = (v: number | null, unit: Metric["unit"]): string =>
  v === null ? "n/a" : unit === "pct" ? `${(v * 100).toFixed(1)}%` : unit === "x" ? `${v.toFixed(2)}×` : unit === "days" ? `${Math.round(v)} days` : v.toFixed(2);

export function factSheet(a: Accounts): string {
  const c = a.data[a.data.length - 1];
  const p = a.data[a.data.length - 2];
  const m = beneish(p, c);
  const z = altman(c);
  return [
    `Company: ${a.name}. Years: ${a.years.join(", ")}.`,
    ...metrics(a).map((x) => `${x.label}: ${x.values.map((v, i) => `${a.years[i]} ${show(v, x.unit)}`).join(", ")}`),
    `Piotroski score: ${piotroski(p, c).filter((t) => t.pass).length} out of 9`,
    z === null ? "" : `Altman Z'' score: ${z.toFixed(2)} (below 1.1 is distress, above 2.6 is safe)`,
    m ? `Beneish M-score: ${m.score.toFixed(2)} (above -1.78 is a warning)` : "",
    "Findings:",
    ...findings(a).map((f) => `- ${f.title}. ${f.detail}`),
  ].filter(Boolean).join("\n");
}

export const INSTRUCTIONS = `You write short credit and equity memos for a careful reader.
Use only the figures in the fact sheet. Never calculate or estimate a new number. If something is not in the sheet, say it is not known.
Write four short paragraphs of plain prose: what the business earned, whether cash backs it up, how safe the balance sheet looks, and three questions to ask management.
No headings, no bullet points, no investment recommendation.`;

const numbersIn = (s: string) => [...s.replace(/−/g, "-").matchAll(/(?<![A-Za-z\d.])-?\d[\d,]*(?:\.\d+)?/g)].map((m) => ({ text: m[0], value: Math.abs(Number(m[0].replace(/,/g, ""))) }));

/** Numbers in the memo that do not appear in the fact sheet. Allows for rounding, small counts and years. */
export function unsupported(memo: string, facts: string): string[] {
  const known = numbersIn(facts).map((n) => n.value);
  const out = new Set<string>();
  for (const n of numbersIn(memo)) {
    if (Number.isInteger(n.value) && n.value <= 5) continue;
    const digits = n.text.split(".")[1]?.length ?? 0;
    const slack = 0.5 * 10 ** -digits + 1e-9;
    if (!known.some((k) => Math.abs(k - n.value) <= slack)) out.add(n.text);
  }
  return [...out];
}

export async function writeMemo(key: string, facts: string, signal: AbortSignal, fetcher: typeof fetch = fetch): Promise<string> {
  let res: Response;
  try {
    res = await fetcher("https://api.anthropic.com/v1/messages", {
      method: "POST",
      signal,
      headers: { "content-type": "application/json", "x-api-key": key, "anthropic-version": "2023-06-01", "anthropic-dangerous-direct-browser-access": "true" },
      body: JSON.stringify({ model: "claude-sonnet-5-6", max_tokens: 2000, system: INSTRUCTIONS, messages: [{ role: "user", content: `Fact sheet:\n${facts}` }] }),
    });
  } catch (e) {
    if (signal.aborted) throw e;
    throw new Error("Could not reach the API. Check your connection and try again.");
  }
  if (res.status === 401) throw new Error("That key was not accepted. Copy it again from the Claude Console.");
  if (res.status === 429) throw new Error("The key has hit its rate limit. Wait a minute, then try again.");
  if (!res.ok) throw new Error(`The API answered with error ${res.status}. Try again in a moment.`);
  const body = (await res.json()) as { content?: { type: string; text?: string }[] };
  const text = (body.content ?? []).filter((b) => b.type === "text").map((b) => b.text ?? "").join("\n").trim();
  if (!text) throw new Error("The reply was empty. Try again.");
  return text;
}
