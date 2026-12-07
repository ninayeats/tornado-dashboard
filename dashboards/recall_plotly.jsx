import React, { useEffect, useMemo, useRef, useState } from "react";
import Plotly from "plotly.js-dist-min";
import { Controls, Given, useGiven, useQuery } from "@malloyyo/dashboard";

// Recall by state, drawn with Plotly (plotly.js-dist-min from the project's
// node_modules; the dashboard bundler resolves and inlines it).
// Everything above "── chart ──" is identical in recall_vega, recall_react and
// recall_plotly, so the three dashboards differ only in the chart itself.

// ── shared: palette, formatting, takeaway, menus, frame ───────────────
const GRAY = "#9AA1AC"; // at or above the national benchmark
const ACCENT = "#D9480F"; // below the national benchmark: where Rule B struggles
const INK = "#1f2937";
const MUTED = "#6b7280";

const isNum = (v) => typeof v === "number" && Number.isFinite(v);
const pct = (v) => (isNum(v) ? `${(v * 100).toFixed(1)}%` : "–");
const int = (v) => (isNum(v) ? Math.round(v).toLocaleString("en-US") : "–");
const signedPts = (v) =>
  !isNum(v) ? "–" : `${v > 0 ? "+" : v < 0 ? "−" : "±"}${Math.abs(v * 100).toFixed(1)} pts`;

// 1 -> "1st", 2 -> "2nd", 3 -> "3rd", 11 -> "11th", 22 -> "22nd"
function ordinal(n) {
  if (!isNum(n)) return "–";
  const t = n % 100;
  const s = t >= 11 && t <= 13 ? "th" : ({ 1: "st", 2: "nd", 3: "rd" }[n % 10] ?? "th");
  return `${n}${s}`;
}

function actionTitle(rows) {
  const valid = rows.filter((r) => isNum(r.vs_average));
  if (!valid.length) return "No state has 30 or more rated casualty tornadoes in this selection";
  const below = valid.filter((r) => r.below_average);
  if (!below.length) return `Rule B meets or beats its national recall in all ${valid.length} states`;
  const worst = below.reduce((m, r) => (r.vs_average < m.vs_average ? r : m));
  return `Rule B misses more casualty tornadoes than average in ${below.length} of ${valid.length} states, worst in ${worst.state} (${signedPts(worst.vs_average)}, n = ${int(worst.casualty_n)})`;
}

function ThresholdSlider() {
  const { value, set, spec } = useGiven("RULE_B_MIN_MILES");
  const min = Number(spec?.tags?.range_min ?? 1);
  const max = Number(spec?.tags?.range_max ?? 40);
  const committed = value != null && value !== "" && isNum(Number(value)) ? Number(value) : 10;
  const [draft, setDraft] = useState(committed);
  useEffect(() => setDraft(committed), [committed]);
  const commit = () => draft !== committed && set(draft);
  return (
    <div style={{ minWidth: 220 }}>
      <div style={{ fontSize: 12, color: "var(--dash-muted, #6b7280)", marginBottom: 4 }}>
        Rule B path threshold: <strong style={{ color: "var(--dash-fg, #333)" }}>≥ {draft} mi</strong>
        {draft === 10 ? " (model default)" : ""}
      </div>
      <input
        type="range" min={min} max={max} step={1} value={draft}
        aria-label="Rule B path-length threshold in miles"
        style={{ width: "100%", accentColor: "var(--dash-accent, #2563eb)" }}
        onChange={(e) => setDraft(Number(e.target.value))}
        onMouseUp={commit} onTouchEnd={commit} onKeyUp={commit}
      />
    </div>
  );
}

function Legend({ national }) {
  const swatch = (c) => ({ display: "inline-block", width: 10, height: 10, borderRadius: 2, background: c, marginRight: 5 });
  return (
    <div style={{ display: "flex", gap: 16, flexWrap: "wrap", fontSize: 12, color: MUTED, margin: "2px 0 10px" }}>
      <span><span style={swatch(ACCENT)} />Below national recall</span>
      <span><span style={swatch(GRAY)} />At or above national recall</span>
      <span>
        <span style={{ display: "inline-block", width: 14, borderTop: `2px dashed ${INK}`, verticalAlign: "middle", marginRight: 5 }} />
        National recall {pct(national)}
      </span>
    </div>
  );
}

function Frame({ dashboard, q, children }) {
  const { value: miles } = useGiven("RULE_B_MIN_MILES");
  const mi = miles != null && miles !== "" ? Number(miles) : 10;
  // recall_rank comes from Malloy; "3rd of 31" counts the states listed.
  // Memoized so the chart gets the SAME array until the query result changes:
  // a fresh array on every render makes the chart reload its data, which
  // clears the hovered bar (and its tooltip) mid-hover.
  const rows = useMemo(
    () => (q.rows ?? []).map((r, _i, all) => ({ ...r, rank_label: `${ordinal(r.recall_rank)} of ${all.length}` })),
    [q.rows],
  );
  const national = rows[0]?.national_recall;
  return (
    <div style={{ maxWidth: 980, margin: "0 auto", padding: "20px 24px", fontFamily: "var(--dash-font)" }}>
      <div style={{ fontSize: 12, color: "var(--dash-muted, #6b7280)", textTransform: "uppercase", letterSpacing: 0.5 }}>
        {dashboard?.title}
      </div>
      <h1 style={{ margin: "4px 0 4px", fontSize: 22, lineHeight: 1.3 }}>
        {q.loading && !rows.length ? "Rule B recall by state" : actionTitle(rows)}
      </h1>
      <div style={{ fontSize: 13, color: "var(--dash-muted, #6b7280)", marginBottom: 12 }}>
        Recall = share of rated casualty tornadoes that Rule B (EF2+ or path ≥ {mi} mi) flags. Benchmark = Rule B's
        recall across all states in the selected years. States with at least 30 rated casualty tornadoes, sorted by recall.
        Hover a bar for the gap vs the benchmark and n.
      </div>
      <Controls>
        <Given name="YEAR_RANGE" />
        <ThresholdSlider />
      </Controls>
      <div style={{ border: "1px solid var(--dash-border, #e4e6eb)", borderRadius: "var(--dash-radius, 8px)", background: "var(--dash-panel-bg, #fff)", color: INK, padding: "12px 16px" }}>
        <Legend national={national} />
        {q.error ? <div style={{ color: "var(--dash-danger, #b91c1c)" }}>{String(q.error.message ?? q.error)}</div> : null}
        {q.loading && !rows.length ? <div style={{ fontSize: 12, color: MUTED }}>Loading…</div> : children(rows)}
      </div>
    </div>
  );
}

// ── chart: Plotly ─────────────────────────────────────────────────────
function PlotlyBars({ rows }) {
  const ref = useRef(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const national = rows[0]?.national_recall;
    const trace = {
      type: "bar",
      orientation: "h",
      x: rows.map((r) => r.recall),
      y: rows.map((r) => r.state),
      marker: { color: rows.map((r) => (r.below_average ? ACCENT : GRAY)) },
      customdata: rows.map((r) => [signedPts(r.vs_average), pct(r.national_recall), int(r.casualty_n), int(r.hits), r.rank_label]),
      hovertemplate:
        "<b>%{y}</b><br>Rank (by recall): <b>%{customdata[4]}</b><br>Recall: %{x:.1%}" +
        "<br>vs national: %{customdata[0]} (national %{customdata[1]})" +
        "<br>Casualty tornadoes (n): <b>%{customdata[2]}</b>, %{customdata[3]} flagged by Rule B<extra></extra>",
    };
    const layout = {
      height: rows.length * 18 + 70,
      margin: { l: 44, r: 16, t: 8, b: 52 },
      paper_bgcolor: "rgba(0,0,0,0)",
      plot_bgcolor: "rgba(0,0,0,0)",
      font: { family: "system-ui, sans-serif", size: 12, color: "#4B5563" },
      bargap: 0.22,
      xaxis: {
        range: [0, 1],
        tickformat: ".0%",
        gridcolor: "#E5E7EB",
        zeroline: true,
        zerolinecolor: "#9CA3AF",
        title: { text: "Recall (share of casualty tornadoes flagged)", font: { size: 12 } },
        fixedrange: true,
      },
      // Query order is recall descending; reversed puts the highest at the top.
      yaxis: { type: "category", autorange: "reversed", fixedrange: true, ticks: "", automargin: true },
      shapes: isNum(national)
        ? [{ type: "line", xref: "x", yref: "paper", x0: national, x1: national, y0: 0, y1: 1, line: { color: INK, width: 1.5, dash: "dash" } }]
        : [],
      hoverlabel: { bgcolor: "#fff", bordercolor: "#d1d5db", font: { color: INK } },
      showlegend: false,
    };
    Plotly.react(el, [trace], layout, { displayModeBar: false, responsive: true });
  }, [rows]);
  useEffect(() => () => ref.current && Plotly.purge(ref.current), []);
  return <div ref={ref} style={{ width: "100%" }} />;
}

export default function Dashboard({ dashboard, givens }) {
  const q = useQuery({ query: "state_recall", givens });
  return (
    <Frame dashboard={dashboard} q={q}>
      {(rows) => <PlotlyBars rows={rows} />}
    </Frame>
  );
}
