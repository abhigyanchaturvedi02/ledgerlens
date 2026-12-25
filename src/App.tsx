import { useMemo, useRef, useState } from "react";
import { EXAMPLE, integrity, LABEL, LINES, parseAccounts, readNumber, toCsv, type Accounts, type Key } from "./accounts";
import { altman, beneish, duPont, findings, metrics, piotroski, type Metric } from "./analysis";
import { factSheet, show, unsupported, writeMemo } from "./memo";
import { ThemeToggle } from "./ThemeToggle";

const nf = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 1 });
const book = (n: number) => (n < 0 ? `(${nf.format(-n)})` : nf.format(n));
const from = (keys: Key[]) => keys.map((k) => LABEL[k]).join(", ");
const pts = (n: number) => (Math.abs(n) < 0.0005 ? "0.0" : `${n < 0 ? "−" : "+"}${Math.abs(n * 100).toFixed(1)}`);

function Cell({ value, label, onCommit }: { value: number; label: string; onCommit: (n: number) => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  return <input aria-label={label} inputMode="decimal" value={draft ?? book(value)} onFocus={(e) => { setDraft(String(value)); requestAnimationFrame(() => e.target.select()); }} onChange={(e) => setDraft(e.target.value)}
    onBlur={() => { const n = readNumber(draft ?? ""); if (Number.isFinite(n) && n !== value) onCommit(n); setDraft(null); }}
    onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); if (e.key === "Escape") { setDraft(String(value)); requestAnimationFrame(() => (e.target as HTMLInputElement).blur()); } }} />;
}

function Trend({ m, years }: { m: Metric; years: string[] }) {
  const v = m.values.filter((x): x is number => x !== null);
  if (v.length < 2) return <span />;
  const lo = Math.min(...v);
  const span = Math.max(...v) - lo || 1;
  const x = (i: number) => 5 + (i / (m.values.length - 1)) * 70;
  const pts2 = m.values.map((n, i) => (n === null ? null : ([x(i), 23 - ((n - lo) / span) * 18] as const)));
  const last = pts2.filter(Boolean).at(-1)!;
  return <svg width="80" height="28" role="img" aria-label={m.values.map((n, i) => `${years[i]} ${show(n, m.unit)}`).join(", ")}><path className="spark" d={pts2.filter(Boolean).map((p, i) => `${i ? "L" : "M"}${p![0]},${p![1]}`).join("")} /><circle className="dot" cx={last[0]} cy={last[1]} r="3.5" /></svg>;
}

export function App() {
  const [acc, setAcc] = useState<Accounts>(EXAMPLE);
  const [hover, setHover] = useState<Key[]>([]);
  const [pinned, setPinned] = useState<{ id: string; keys: Key[] } | null>(null);
  const [draft, setDraft] = useState("");
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const [key, setKey] = useState("");
  const [memo, setMemo] = useState<{ text: string; odd: string[] } | null>(null);
  const [busy, setBusy] = useState(false);
  const [memoError, setMemoError] = useState("");
  const file = useRef<HTMLInputElement>(null);
  const abort = useRef<AbortController | null>(null);

  const n = acc.data.length;
  const p = acc.data[n - 2];
  const c = acc.data[n - 1];
  const ms = useMemo(() => metrics(acc), [acc]);
  const fs = useMemo(() => findings(acc), [acc]);
  const problems = useMemo(() => integrity(acc), [acc]);
  const dp = duPont(p, c);
  const tests = piotroski(p, c);
  const z = altman(c);
  const mScore = beneish(p, c);
  const lit = new Set(hover.length ? hover : pinned?.keys ?? []);
  const isExample = acc.name === EXAMPLE.name;
  const passed = tests.filter((t) => t.pass).length;

  const replace = (a: Accounts) => { abort.current?.abort(); setAcc(a); setPinned(null); setMemo(null); setMemoError(""); setError(""); };
  const load = (text: string, label: string) => {
    try { replace(parseAccounts(text, label.trim() || "Your company")); } catch (e) { setError(e instanceof Error ? e.message : "That file could not be read."); }
  };
  const trace = (id: string, keys: Key[]) => ({
    onPointerEnter: () => setHover(keys), onPointerLeave: () => setHover([]), onFocus: () => setHover(keys), onBlur: () => setHover([]),
    onClick: () => setPinned(pinned?.id === id ? null : { id, keys }), "aria-pressed": pinned?.id === id,
  });
  const ask = async () => {
    abort.current?.abort();
    const ctl = new AbortController();
    abort.current = ctl;
    setBusy(true); setMemoError(""); setMemo(null);
    try {
      const facts = factSheet(acc);
      const text = await writeMemo(key.trim(), facts, ctl.signal);
      if (!ctl.signal.aborted) setMemo({ text, odd: unsupported(text, facts) });
    } catch (e) {
      if (!ctl.signal.aborted) setMemoError(e instanceof Error ? e.message : "The memo could not be written.");
    } finally {
      if (abort.current === ctl) setBusy(false);
    }
  };
  const download = () => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([toCsv(acc)], { type: "text/csv" }));
    a.download = "accounts.csv"; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };

  let group = "";
  return (
    <>
      <header className="bar"><strong className="brand">LedgerLens</strong><nav aria-label="Page"><a href="#own">Use your own accounts</a><ThemeToggle /></nav></header>
      <main>
        <div className="desk">
          <section className="ledger" aria-label="Accounts">
            <div className="ledger-head"><h2>{acc.name}</h2><p>Figures in the unit you entered. Change any number and everything recalculates.</p></div>
            {problems.length > 0 && <div className="problem" role="status"><strong>These accounts don’t tie up</strong><ul>{problems.map((x) => <li key={x}>{x}</li>)}</ul></div>}
            <div className="scroll"><table>
              <thead><tr><th scope="col">Line</th>{acc.years.map((y) => <th scope="col" key={y}>{y}</th>)}</tr></thead>
              {["Profit and loss", "Balance sheet", "Cash flow and shares"].map((g) => (
                <tbody key={g}>
                  {LINES.filter((l) => l.group === g).map((l) => {
                    const first = group !== g;
                    group = g;
                    return [
                      first && <tr className="group" key={g}><th scope="rowgroup" colSpan={acc.years.length + 1}>{g}</th></tr>,
                      <tr key={l.key} className={`${"total" in l ? "total" : ""} ${lit.has(l.key) ? "lit" : ""}`}>
                        <th scope="row">{l.label}</th>
                        {acc.data.map((y, i) => <td key={i} className={y[l.key] < 0 ? "neg" : ""}><Cell value={y[l.key]} label={`${l.label}, ${acc.years[i]}`} onCommit={(v) => { setAcc({ ...acc, data: acc.data.map((d, j) => (j === i ? { ...d, [l.key]: v } : d)) }); setMemo(null); }} /></td>)}
                      </tr>,
                    ];
                  })}
                </tbody>
              ))}
            </table></div>
            <button type="button" onClick={download}>Download as CSV</button>
          </section>

          <div className="reading">
            <section>
              <h1>{fs[0] ? `${fs[0].title}.` : "Nothing in these accounts stands out."}</h1>
              <p className="lede">Point at any statement on this side and the lines behind it light up in the accounts. Select it to keep them lit.</p>
              <ul className="findings">
                {fs.map((f, i) => (
                  <li key={f.title}><button type="button" className={`finding ${f.tone}`} {...trace(`f${i}`, f.uses)}>
                    <span className="tone">{f.tone === "bad" ? "Look into" : f.tone === "note" ? "Worth noting" : "In its favour"}</span>
                    {i > 0 && <strong>{f.title}</strong>}<span>{f.detail}</span><span className="from">From {from(f.uses)}</span>
                  </button></li>
                ))}
              </ul>
            </section>

            <section>
              <h2>{dp ? `Return on equity went from ${(dp.before * 100).toFixed(1)}% to ${(dp.after * 100).toFixed(1)}%` : "Return on equity can’t be split for a loss-making year"}</h2>
              {dp ? <>
                <p className="note">How many points each cause added or took away. They add up to the whole change of {pts(dp.after - dp.before)}.</p>
                <div className="causes">{dp.parts.map((x) => {
                  const max = Math.max(...dp.parts.map((q) => Math.abs(q.effect)), 1e-9);
                  return <button type="button" key={x.id} {...trace(`d${x.id}`, x.uses)}><span>{x.label}</span><span className="track"><i className={x.effect < 0 ? "down" : "up"} style={{ width: `${(Math.abs(x.effect) / max) * 50}%` }} /></span><b>{pts(x.effect)}</b></button>;
                })}</div>
              </> : <p className="note">The split needs a profit in both years. The other checks below still work.</p>}
            </section>

            <section>
              <h2>Three standard scores</h2>
              <div className="scores">
                <div><h3>Piotroski: {passed} of 9</h3><p className="note">{passed >= 7 ? "The business got stronger on most counts." : passed >= 4 ? "Some things improved, others slipped." : "It got weaker on most counts."}</p>
                  <ul className="tests">{tests.map((t, i) => <li key={t.label}><button type="button" className={t.pass ? "pass" : "fail"} {...trace(`p${i}`, t.uses)}><span aria-hidden="true">{t.pass ? "✓" : "✕"}</span>{t.label}<span className="sr">{t.pass ? ", passed" : ", failed"}</span></button></li>)}</ul></div>
                <div><h3>Altman Z″: {z === null ? "n/a" : z.toFixed(2)}</h3><p className="note">{z === null ? "It needs assets and liabilities above zero." : z > 2.6 ? "Above 2.6, the range where failures are rare." : z >= 1.1 ? "Between 1.1 and 2.6, the uncertain middle." : "Below 1.1, the range where failures cluster."}</p>
                  <h3>Beneish M: {mScore ? mScore.score.toFixed(2).replace("-", "−") : "n/a"}</h3><p className="note">{!mScore ? "One of its inputs is zero, so it can’t be worked out." : mScore.score > -1.78 ? "Above −1.78. The pattern resembles companies later found to have stretched their earnings. It is a prompt to look closer, not proof." : "Below −1.78, so no sign of stretched earnings."}</p>
                  {mScore && <><p className="small">What pushed it up most</p><ul className="tests">{[...mScore.parts].map((x) => ({ ...x, push: x.weight * (x.value - x.neutral) })).sort((a, b) => b.push - a.push).filter((x) => x.push > 0.005).slice(0, 3).map((x, i) => <li key={x.label}><button type="button" {...trace(`m${i}`, x.uses)}>{x.label}<b>+{x.push.toFixed(2)}</b></button></li>)}</ul></>}</div>
              </div>
            </section>

            <section>
              <h2>Ratios</h2>
              <div className="ratios">{ms.map((m) => {
                const a = m.values[n - 2];
                const b = m.values[n - 1];
                const dir = a === null || b === null || m.better === null || Math.abs(b - a) < Math.abs(a) * 0.01 ? "" : (b > a) === (m.better === "up") ? "better" : "worse";
                return <button type="button" key={m.id} title={m.formula} {...trace(`r${m.id}`, m.uses)}><span className="r-name">{m.label}<small>{m.formula}</small></span><Trend m={m} years={acc.years} /><b>{show(b, m.unit)}</b><span className={`dir ${dir}`}>{dir ? dir[0].toUpperCase() + dir.slice(1) : m.better === null ? "" : "Steady"}</span></button>;
              })}</div>
            </section>

            <section className="memo">
              <h2>Write it up with Claude</h2>
              <p className="note">Optional. Everything above is worked out by fixed rules. With your own API key, Claude can turn it into a one-page memo. It receives only the figures on this page, and every number it writes is checked against them.</p>
              <form onSubmit={(e) => { e.preventDefault(); if (key.trim()) void ask(); }}>
                <label htmlFor="key">Claude API key</label>
                <div className="row"><input id="key" type="password" autoComplete="off" value={key} onChange={(e) => setKey(e.target.value)} />{busy ? <button type="button" onClick={() => { abort.current?.abort(); setBusy(false); }}>Stop writing</button> : <button className="primary" type="submit" disabled={!key.trim()}>Write memo</button>}</div>
                <p className="small">Used for this request only and never stored. It is sent to Anthropic and to nobody else.</p>
              </form>
              <div aria-live="polite">
                {busy && <p className="note">Writing the memo…</p>}
                {memoError && <p className="error">{memoError}</p>}
                {memo && <article>{memo.text.split(/\n{2,}/).map((t, i) => <p key={i}>{t}</p>)}<p className={memo.odd.length ? "error" : "ok"}>{memo.odd.length ? `Check before you rely on it. These numbers are not in the accounts: ${memo.odd.join(", ")}.` : "Every number in this memo matches the figures on this page."}</p></article>}
              </div>
            </section>
          </div>
        </div>

        <section className="own" id="own">
          <h2>Use your own accounts</h2>
          <p className="note">Paste from a spreadsheet, or choose a CSV. Years go across the top and one line goes in each row. Names like “Sundry debtors”, “PAT” or “Net block” are understood. Nothing leaves this browser.</p>
          <label htmlFor="co">Company name</label><input id="co" value={name} maxLength={80} onChange={(e) => setName(e.target.value)} />
          <label htmlFor="csv">Accounts</label><textarea id="csv" rows={6} spellCheck={false} placeholder={"Line,FY25,FY26\nRevenue,21160,25180\nCOGS,13120,15990"} value={draft} aria-invalid={!!error} onChange={(e) => { setDraft(e.target.value); setError(""); }} />
          {error && <p className="error" role="alert">{error}</p>}
          <div className="row"><button type="button" className="primary" onClick={() => load(draft, name)}>Read these accounts</button><button type="button" onClick={() => file.current?.click()}>Choose a CSV file</button>
            <input ref={file} type="file" accept=".csv,text/csv" hidden onChange={async (e) => { const f = e.target.files?.[0]; if (f) load(await f.text(), name || f.name.replace(/\.csv$/i, "")); e.target.value = ""; }} />
            {!isExample && <button type="button" onClick={() => replace(EXAMPLE)}>Back to the example</button>}</div>
          <details><summary>The {LINES.length} lines it needs</summary><p>{LINES.map((l) => l.label).join(", ")}.</p></details>
        </section>
      </main>
      <footer>Built by <a href="https://github.com/abhigyanchaturvedi02">Abhigyan Chaturvedi</a>. Scores are screens, not verdicts, and this is not investment advice. <a href="https://github.com/abhigyanchaturvedi02/ledgerlens">Source</a> · <a href="privacy/">Privacy</a></footer>
    </>
  );
}
