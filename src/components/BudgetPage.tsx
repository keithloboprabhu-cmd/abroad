"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { CITIES, tripTitle } from "@/data/cities";
import { CURRENCIES, RATES, money, ratesDate } from "@/data/rates";
import { burnDown, convert, type BurnPoint } from "@/lib/budget";
import { addDays, dayOfMonth, diffDays, formatLong, formatRange, formatShort, isISODate, month } from "@/lib/dates";
import type { ExpenseCategory, ISODate } from "@/lib/model";
import type { PlanContext, PlanState } from "@/lib/plan";
import { useSemester } from "@/lib/store";
import { sortWindows } from "@/lib/windows";
import { navFrom } from "./nav";
import { Sheet } from "./Sheet";
import { TopBar } from "./TopBar";
import { useAppReady } from "./useAppReady";
import { usePlan } from "./usePlan";
import "./app.css";
import "./ui.css";
import "./onboarding.css";
import "./schedule.css";
import "./trip.css";
import "./budget.css";

const LINKS = navFrom("/budget");
const CATEGORIES: { id: ExpenseCategory; label: string }[] = [
  { id: "flights", label: "Flights" },
  { id: "stay", label: "Stay" },
  { id: "food", label: "Food" },
  { id: "fun", label: "Fun" },
  { id: "transport", label: "Transport" },
  { id: "other", label: "Other" },
];
const CATEGORY_LABEL = Object.fromEntries(CATEGORIES.map((c) => [c.id, c.label])) as Record<ExpenseCategory, string>;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function RemoveIcon() {
  return (
    <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
      <path d="m4 4 8 8M12 4l-8 8" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
    </svg>
  );
}

/**
 * Money left over the semester: a stepped line that drops on each day with
 * spending, against a dashed even-pace line to zero. One series, so no legend;
 * the pace line and the latest value are labeled directly.
 */
function BurnChart({ points, start, end, today, total, currency }: { points: BurnPoint[]; start: ISODate; end: ISODate; today: ISODate; total: number; currency: string }) {
  const wrap = useRef<HTMLDivElement>(null);
  // Starts narrow, so the chart can never be what makes its container wide; the observer sets the real width.
  const [width, setWidth] = useState(280);
  const [hover, setHover] = useState<number | null>(null);

  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setWidth(Math.max(280, el.clientWidth)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const H = 220;
  const pad = { top: 18, right: 14, bottom: 26, left: 52 };
  const span = Math.max(1, diffDays(start, end));
  const lows = points.map((p) => p.left);
  const yMax = Math.max(total, ...lows, 1);
  const yMin = Math.min(0, ...lows);
  const x = (d: ISODate) => pad.left + (Math.min(span, Math.max(0, diffDays(start, d))) / span) * (width - pad.left - pad.right);
  const y = (v: number) => pad.top + ((yMax - v) / (yMax - yMin)) * (H - pad.top - pad.bottom);

  // Stepped path: money stays level until the next day with spending.
  let path = `M${x(points[0].date)} ${y(total)}V${y(points[0].left)}`;
  for (let i = 1; i < points.length; i++) path += `H${x(points[i].date)}V${y(points[i].left)}`;

  const last = points[points.length - 1];
  const months: { day: ISODate; label: string }[] = [];
  for (let d = start; d <= end; d = addDays(d, 1)) if (dayOfMonth(d) === 1) months.push({ day: d, label: MONTHS[month(d)] });
  const ticks = [yMax, yMax / 2, 0];
  const shown = hover !== null ? points[hover] : null;
  const todayInRange = today >= start && today <= end;

  const nearest = (clientX: number) => {
    const r = wrap.current!.getBoundingClientRect();
    const px = clientX - r.left;
    // The value at a day is the last point on or before it.
    let best = 0;
    for (let i = 0; i < points.length; i++) if (x(points[i].date) <= px + 4) best = i;
    setHover(best);
  };

  return (
    <div ref={wrap} className="burn" onPointerMove={(e) => nearest(e.clientX)} onPointerLeave={() => setHover(null)}>
      <svg width={width} height={H} role="img" aria-label={`Money left over the semester. ${money(last.left, currency)} left as of ${formatLong(last.date)}.`}>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={pad.left} x2={width - pad.right} y1={y(t)} y2={y(t)} className="burn-grid" />
            <text x={pad.left - 8} y={y(t)} dy="0.32em" textAnchor="end" className="burn-tick">
              {money(t, currency)}
            </text>
          </g>
        ))}
        {months.map((m) => (
          <text key={m.day} x={x(m.day)} y={H - 6} className="burn-tick">
            {m.label}
          </text>
        ))}

        {/* Even pace: spend the same every day and land on zero. */}
        <line x1={x(start)} y1={y(total)} x2={x(end)} y2={y(0)} className="burn-pace" />
        <text x={x(addDays(start, Math.round(span * 0.62))) + 8} y={y(total * 0.38) - 10} className="burn-note">
          Even pace
        </text>

        {todayInRange && (
          <>
            <line x1={x(today)} x2={x(today)} y1={pad.top - 6} y2={H - pad.bottom} className="burn-today" />
            <text x={x(today) + 6} y={H - pad.bottom - 7} className="burn-note">
              Today
            </text>
          </>
        )}

        <path d={path} className="burn-line" />
        <circle cx={x(last.date)} cy={y(last.left)} r="5" className="burn-dot" />
        {!shown && (
          <text
            x={x(last.date) > width * 0.7 ? x(last.date) - 10 : x(last.date) + 10}
            y={y(last.left)}
            dy={y(last.left) < pad.top + 14 ? "1.5em" : "-0.7em"}
            textAnchor={x(last.date) > width * 0.7 ? "end" : "start"}
            className="burn-value"
          >
            {money(last.left, currency)} left
          </text>
        )}

        {shown && (
          <>
            <line x1={x(shown.date)} x2={x(shown.date)} y1={pad.top} y2={H - pad.bottom} className="burn-cross" />
            <circle cx={x(shown.date)} cy={y(shown.left)} r="5" className="burn-dot" />
          </>
        )}
      </svg>
      {shown && (
        <div
          className="burn-tip"
          style={{
            left: Math.min(Math.max(x(shown.date), 70), width - 70),
            top: y(shown.left),
          }}
        >
          <strong>{money(shown.left, currency)} left</strong>
          <span className="mono">{formatShort(shown.date)}</span>
        </div>
      )}
      <table className="sr-only">
        <caption>Money left by day</caption>
        <tbody>
          {points.map((p) => (
            <tr key={p.date}>
              <th scope="row">{formatLong(p.date)}</th>
              <td>{money(p.left, currency)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Budget({ ctx, state }: { ctx: PlanContext; state: PlanState }) {
  const store = useSemester();
  const { budget, expenses, trips } = state;
  const semester = state.semester!;
  const s = ctx.summary;
  const currency = budget.currency;

  const points = useMemo(
    () => burnDown(s.discretionary, expenses, currency, RATES, semester.start, ctx.today < semester.start ? semester.start : ctx.today > semester.end ? semester.end : ctx.today),
    [s.discretionary, expenses, currency, semester, ctx.today],
  );
  const tripOptions = useMemo(() => {
    const byWindow = new Map(trips.map((t) => [t.windowId, t]));
    return sortWindows(state.windows).flatMap((w) => {
      const t = byWindow.get(w.id);
      const city = t && CITIES[t.cityId];
      return city ? [{ id: w.id, label: `${tripTitle(t)}, ${formatRange(w.start, w.end)}` }] : [];
    });
  }, [trips, state.windows]);
  const tripLabel = Object.fromEntries(tripOptions.map((o) => [o.id, o.label]));

  // First-run total, saved only when the student presses Set budget
  const [draftTotal, setDraftTotal] = useState("");

  // Fixed-cost form
  const [fixedName, setFixedName] = useState("");
  const [fixedAmount, setFixedAmount] = useState("");
  const [fixedCurrency, setFixedCurrency] = useState(currency);

  // Expense form
  const [amount, setAmount] = useState("");
  const [expCurrency, setExpCurrency] = useState("EUR");
  const [category, setCategory] = useState<ExpenseCategory>("food");
  const [date, setDate] = useState(ctx.today);
  const [windowId, setWindowId] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState("");

  // Drawers and the expense filter
  const [logging, setLogging] = useState(false);
  const [editingBudget, setEditingBudget] = useState(false);
  const [filter, setFilter] = useState<ExpenseCategory | "all">("all");
  const [showAll, setShowAll] = useState(false);
  const byCategory = useMemo(() => {
    const sums = new Map<ExpenseCategory, number>();
    for (const e of expenses) sums.set(e.category, (sums.get(e.category) ?? 0) + convert(e.amount, e.currency, currency, RATES));
    return CATEGORIES.flatMap((c) => (sums.has(c.id) ? [[c.id, sums.get(c.id)!] as const] : [])).sort((a, b) => b[1] - a[1]);
  }, [expenses, currency]);
  const shownExpenses = filter === "all" ? expenses : expenses.filter((e) => e.category === filter);

  const addExpense = (e: React.FormEvent) => {
    e.preventDefault();
    const n = Number(amount);
    if (!amount || !Number.isFinite(n) || n <= 0) return setError("Add an amount above zero.");
    if (!isISODate(date)) return setError("Add the date you paid.");
    store.addExpense({
      amount: n,
      currency: expCurrency,
      category,
      date,
      windowId: windowId || undefined,
      note: note.trim(),
    });
    setAmount("");
    setNote("");
    setError("");
    setLogging(false);
  };

  // How spending compares with an even pace to zero, in one line.
  const asOf = points[points.length - 1];
  const span = Math.max(1, diffDays(semester.start, semester.end));
  const evenLeft = s.discretionary * (1 - Math.min(1, Math.max(0, diffDays(semester.start, asOf.date) / span)));
  const ahead = asOf.left - evenLeft;
  const pace =
    ctx.today < semester.start
      ? "Starts when the semester does."
      : Math.abs(ahead) < 1
        ? "Right on an even pace."
        : ahead > 0
          ? `${money(ahead, currency)} more left than an even pace.`
          : `${money(-ahead, currency)} less left than an even pace.`;

  // Where "yours to spend" has gone: spent, set aside for trips, and what is left.
  const parts = [
    { id: "spent", label: "Spent", value: s.spent, note: `${expenses.length} ${expenses.length === 1 ? "expense" : "expenses"}` },
    { id: "trips", label: "Set aside for trips", value: s.planned, note: "planned and booked" },
    { id: "left", label: "Left", value: Math.max(0, s.left), note: `${s.freeWindowsLeft} free ${s.freeWindowsLeft === 1 ? "weekend" : "weekends"}` },
  ];
  const whole = Math.max(
    1,
    parts.reduce((n, p) => n + p.value, 0),
  );

  return (
    <main className="page">
      <TopBar clock={{ city: ctx.home.name, timeZone: ctx.home.tz }} links={LINKS} />
      <div className="page-body">
        <header className="page-head">
          <h1 className="sheet-title">Budget</h1>
          {state.clock && <p className="sheet-lede">The demo treats {formatLong(state.clock)} as today.</p>}
        </header>

        {!ctx.hasBudget ? (
          <section className="sheet panel budget-start" aria-labelledby="start-title">
            <h2 id="start-title" className="panel-title">
              How much can you spend this semester?
            </h2>
            <form
              className="budget-start-form"
              onSubmit={(e) => {
                e.preventDefault();
                const n = Number(draftTotal);
                if (Number.isFinite(n) && n > 0) store.setBudgetTotal(n);
              }}
            >
              <label className="field">
                <span>Total, in {currency}</span>
                <input type="number" inputMode="decimal" min={0} step={50} value={draftTotal} placeholder="5000" onChange={(e) => setDraftTotal(e.target.value)} />
              </label>
              <button type="submit" className="btn btn-primary" disabled={!(Number(draftTotal) > 0)}>
                Set budget
              </button>
            </form>
            <p className="panel-note">A rough number is fine. Abroad! splits what is left across your free weekends, and you can change it any time.</p>
          </section>
        ) : (
          <>
            <section className="money" aria-label="Safe to spend">
              <dl className="money-top">
                <div className="tile-hero">
                  <dt>Safe to spend per weekend</dt>
                  <dd className="mono">{s.safeSpend === null ? "–" : money(s.safeSpend, currency)}</dd>
                  {s.safeSpend === null && <p className="money-none">No free weekends left.</p>}
                </div>
              </dl>
              <div className="money-actions">
                <button type="button" className="btn btn-primary" aria-haspopup="dialog" onClick={() => setLogging(true)}>
                  <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
                    <path d="M8 3v10M3 8h10" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
                  </svg>
                  Log expense
                </button>
                <button type="button" className="btn btn-quiet money-edit" aria-haspopup="dialog" onClick={() => setEditingBudget(true)}>
                  Change budget
                </button>
              </div>

              <div className="money-split">
                <p className="money-of">
                  Of <strong className="mono">{money(s.discretionary, currency)}</strong> yours to spend{" "}
                  <span>
                    ({money(s.total, currency)} minus {money(s.fixed, currency)} fixed)
                  </span>
                </p>
                <div className="money-bar" aria-hidden="true">
                  {parts.map((p) => p.value > 0 && <i key={p.id} data-part={p.id} style={{ flexGrow: p.value / whole }} />)}
                </div>
                <dl className="money-key">
                  {parts.map((p) => (
                    <div key={p.id} data-part={p.id}>
                      <dt>{p.label}</dt>
                      <dd className="mono">{money(p.value, currency)}</dd>
                      <p>{p.note}</p>
                    </div>
                  ))}
                </dl>
              </div>
            </section>
            {s.left < 0 && <p className="flag">You are {money(-s.left, currency)} over. Trim a planned trip or raise the budget.</p>}
          </>
        )}

        {ctx.hasBudget && (
          <div className="budget-grid">
            <section className="sheet panel" aria-labelledby="expenses-title">
              <h2 id="expenses-title" className="panel-title">
                Expenses
              </h2>
              {byCategory.length > 1 && (
                <div className="chips spend-filter" role="radiogroup" aria-label="Show expenses for">
                  <button type="button" role="radio" className="chip" aria-checked={filter === "all"} onClick={() => setFilter("all")}>
                    All <span className="mono">{money(s.spent, currency)}</span>
                  </button>
                  {byCategory.map(([id, total]) => (
                    <button key={id} type="button" role="radio" className="chip" aria-checked={filter === id} onClick={() => setFilter(id)}>
                      {CATEGORY_LABEL[id]} <span className="mono">{money(total, currency)}</span>
                    </button>
                  ))}
                </div>
              )}
              {shownExpenses.length === 0 ? (
                <p className="empty">{expenses.length === 0 ? "Nothing logged yet. Log what you pay and it replaces the estimate for that trip." : "Nothing in this group."}</p>
              ) : (
                <ul className="rows">
                  {shownExpenses.slice(0, showAll ? undefined : 5).map((e) => (
                    <li className="row" key={e.id}>
                      <div className="row-main">
                        <div className="row-title">{e.note || CATEGORY_LABEL[e.category]}</div>
                        <div className="row-sub">
                          <span className="mono">{formatShort(e.date)}</span>, {CATEGORY_LABEL[e.category]}
                          {e.windowId && tripLabel[e.windowId] ? `, ${tripLabel[e.windowId]}` : ""}
                        </div>
                      </div>
                      <div className="band-prices mono">
                        <span>{money(e.amount, e.currency)}</span>
                        {e.currency !== currency && <span>{money(convert(e.amount, e.currency, currency, RATES), currency)}</span>}
                      </div>
                      <button
                        type="button"
                        className="icon-btn"
                        onClick={() => store.removeExpense(e.id)}
                        aria-label={`Remove ${e.note || CATEGORY_LABEL[e.category]}, ${money(e.amount, e.currency)}`}
                      >
                        <RemoveIcon />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              {shownExpenses.length > 5 && (
                <button type="button" className="text-link" aria-expanded={showAll} onClick={() => setShowAll((v) => !v)}>
                  {showAll ? "Show fewer" : `Show all ${shownExpenses.length} expenses`}
                </button>
              )}
              <p className="panel-note">Converted at sample rates from {formatLong(ratesDate)}.</p>
            </section>

            <details className="sheet panel fold pace">
              <summary>
                <span className="pace-sum">
                  <span className="panel-title">Spending pace</span>
                  <span className="fold-meta">{pace}</span>
                </span>
              </summary>
              <BurnChart points={points} start={semester.start} end={semester.end} today={ctx.today} total={s.discretionary} currency={currency} />
              <p className="panel-note">The line is money left. Above the dashed even pace means you are spending slower than you could.</p>
            </details>
          </div>
        )}

        <Sheet open={logging} onClose={() => setLogging(false)} label="Log an expense" head={<h2 className="sheet-drawer-h">Log an expense</h2>}>
          <form className="expense-form" onSubmit={addExpense} noValidate>
            <div className="field-row">
              <label className="field">
                <span>Amount</span>
                <input type="number" inputMode="decimal" min={0} step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} />
              </label>
              <label className="field">
                <span>Currency</span>
                <select value={expCurrency} onChange={(e) => setExpCurrency(e.target.value)}>
                  {CURRENCIES.map((c) => (
                    <option key={c}>{c}</option>
                  ))}
                </select>
              </label>
            </div>
            <div className="field">
              <span id="cat-label">What for</span>
              <div className="chips" role="radiogroup" aria-labelledby="cat-label">
                {CATEGORIES.map((c) => (
                  <button key={c.id} type="button" role="radio" className="chip" aria-checked={category === c.id} onClick={() => setCategory(c.id)}>
                    {c.label}
                  </button>
                ))}
              </div>
            </div>
            <details className="fold">
              <summary>
                When and which trip{" "}
                <span className="fold-meta">
                  {date === ctx.today ? "today" : formatShort(date)}, {windowId && tripLabel[windowId] ? tripLabel[windowId] : "not a trip"}
                </span>
              </summary>
              <div className="field-row">
                <label className="field">
                  <span>Date paid</span>
                  <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
                </label>
                <label className="field">
                  <span>Trip (optional)</span>
                  <select value={windowId} onChange={(e) => setWindowId(e.target.value)}>
                    <option value="">Not a trip</option>
                    {tripOptions.map((o) => (
                      <option key={o.id} value={o.id}>
                        {o.label}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            </details>
            <label className="field">
              <span>Note (optional)</span>
              <input type="text" value={note} onChange={(e) => setNote(e.target.value)} />
            </label>
            {error && <p className="field-error">{error}</p>}
            <button type="submit" className="btn btn-primary">
              Log expense
            </button>
          </form>
        </Sheet>

        <Sheet open={editingBudget} onClose={() => setEditingBudget(false)} label="Your budget" head={<h2 className="sheet-drawer-h">Your budget</h2>}>
          <label className="field">
            <span>Total for the semester, in {currency}</span>
            <input
              type="number"
              inputMode="decimal"
              min={0}
              step={50}
              value={budget.total || ""}
              placeholder="5000"
              onChange={(e) => store.setBudgetTotal(Number(e.target.value) || 0)}
            />
          </label>
          <h3 className="guide-sub">
            Fixed costs <span className="fold-meta">{budget.fixed.length === 0 ? "none yet" : `${money(s.fixed, currency)} in total`}</span>
          </h3>
          {budget.fixed.length === 0 ? (
            <p className="empty">Nothing fixed yet. Add things you will pay no matter what, like a phone plan or a transit pass.</p>
          ) : (
            <ul className="rows">
              {budget.fixed.map((f) => (
                <li className="row" key={f.id}>
                  <div className="row-main">
                    <div className="row-title">{f.name}</div>
                    {f.currency !== currency && <div className="row-sub">about {money(convert(f.amount, f.currency, currency, RATES), currency)}</div>}
                  </div>
                  <span className="mono row-price">{money(f.amount, f.currency)}</span>
                  <button type="button" className="icon-btn" onClick={() => store.removeFixedCost(f.id)} aria-label={`Remove ${f.name}`}>
                    <RemoveIcon />
                  </button>
                </li>
              ))}
            </ul>
          )}
          <form
            className="add-form"
            onSubmit={(e) => {
              e.preventDefault();
              const n = Number(fixedAmount);
              if (!fixedName.trim() || !Number.isFinite(n) || n <= 0) return;
              store.addFixedCost({
                name: fixedName.trim(),
                amount: n,
                currency: fixedCurrency,
              });
              setFixedName("");
              setFixedAmount("");
            }}
          >
            <label className="field">
              <span>Fixed cost</span>
              <input type="text" value={fixedName} onChange={(e) => setFixedName(e.target.value)} placeholder="Phone plan" />
            </label>
            <div className="field-row">
              <label className="field">
                <span>Amount</span>
                <input type="number" inputMode="decimal" min={0} value={fixedAmount} onChange={(e) => setFixedAmount(e.target.value)} />
              </label>
              <label className="field">
                <span>Currency</span>
                <select value={fixedCurrency} onChange={(e) => setFixedCurrency(e.target.value)}>
                  {CURRENCIES.map((c) => (
                    <option key={c}>{c}</option>
                  ))}
                </select>
              </label>
            </div>
            <button type="submit" className="btn btn-quiet">
              Add fixed cost
            </button>
          </form>
        </Sheet>
      </div>
    </main>
  );
}

/** Total budget, fixed costs, expenses, and the safe spend per weekend they leave. */
export function BudgetPage() {
  const ready = useAppReady();
  const router = useRouter();
  const { state, ctx } = usePlan();

  useEffect(() => {
    if (ready && !ctx) router.replace("/onboarding");
  }, [ready, ctx, router]);

  return ready && ctx ? <Budget ctx={ctx} state={state} /> : <main className="page" aria-busy="true" />;
}
