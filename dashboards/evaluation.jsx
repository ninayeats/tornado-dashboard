import React, { useEffect, useMemo, useRef, useState } from "react";
import Plotly from "plotly.js-dist-min";
import { Controls, Given, useGiven, useQuery } from "@malloyyo/dashboard";

// Layout for dashboards/evaluation.malloy. Every number comes from a query in
// that file; this component only arranges it, words the takeaways and draws
// the charts (Plotly, as in recall_plotly). One consistent colour per rule everywhere: Rule A neutral gray,
// Rule B the accent blue.
const COLOR_A = "#7B8494";
const COLOR_B = "#2563EB";
const MIN_N_FOR_CALLOUT = 30; // smaller groups are shown, but never quoted in a title

// ── formatting ───────────────────────────────────────────────────────
const isNum = (v) => typeof v === "number" && Number.isFinite(v);
const pct = (v) => (isNum(v) ? `${(v * 100).toFixed(1)}%` : "–");
const f1fmt = (v) => (isNum(v) ? v.toFixed(3) : "–");
const int = (v) => (isNum(v) ? Math.round(v).toLocaleString("en-US") : "–");
const pts = (v) => (isNum(v) ? Math.abs(v * 100).toFixed(1) : "–");
const signedPts = (v) =>
  !isNum(v) ? "–" : `${v > 0 ? "+" : v < 0 ? "−" : "±"}${pts(v)} pts`;
const signedF1 = (v) =>
  !isNum(v) ? "–" : `${v > 0 ? "+" : v < 0 ? "−" : "±"}${Math.abs(v).toFixed(3)}`;
const TIE = 0.0005; // under 0.05 pts counts as a tie

// ── takeaway wording (adapts to the current filters) ──────────────────
function headline(k) {
  if (!k || !isNum(k.recall_gap) || !isNum(k.precision_gap)) {
    return "Not enough rated casualty tornadoes in this selection to compare the rules";
  }
  const r = k.recall_gap;
  const p = k.precision_gap;
  const recallPart =
    r > TIE
      ? `Rule B catches ${pts(r)} pts more casualty tornadoes`
      : r < -TIE
        ? `Rule B catches ${pts(r)} pts fewer casualty tornadoes`
        : "Both rules catch the same share of casualty tornadoes";
  const precisionPart =
    p < -TIE
      ? `at a ${pts(p)}-pt cost in precision`
      : p > TIE
        ? `and is ${pts(p)} pts more precise`
        : "with equal precision";
  return `${recallPart}, ${precisionPart}`;
}

function f1Note(k) {
  if (!k || !isNum(k.a_f1) || !isNum(k.b_f1)) return null;
  const g = k.f1_gap;
  const who = Math.abs(g) < TIE ? "F1 is a tie" : `F1 favors Rule ${g > 0 ? "B" : "A"}`;
  return `${who} (${f1fmt(k.a_f1)} vs ${f1fmt(k.b_f1)}), weighting precision and recall equally.`;
}

// One plain-English sentence on the trade-off: what Rule B's extra catches
// cost in extra tornadoes flagged. Numbers come from the evaluation query.
function tradeOff(k) {
  if (!k || !isNum(k.extra_hits) || !isNum(k.extra_flagged) || !k.rated_n) return null;
  const h = k.extra_hits;
  const f = k.extra_flagged;
  const share = (v) => (isNum(v) ? `${Math.round(v * 100)} in 100` : "–");
  const why =
    isNum(k.a_precision) && isNum(k.b_precision) && k.b_precision < k.a_precision
      ? `, so a smaller share of its alerts turn out to involve casualties (about ${share(k.b_precision)}, against ${share(k.a_precision)} for Rule A)`
      : "";
  if (h > 0 && f > 0) {
    return `Rule B catches about ${int(h)} more casualty ${h === 1 ? "tornado" : "tornadoes"} than Rule A, but sends teams to about ${int(f)} more tornadoes to do it${why}.`;
  }
  if (h === 0 && f === 0) return "In this selection both rules flag exactly the same tornadoes.";
  if (h === 0) return `Rule B flags about ${int(f)} more tornadoes than Rule A here but catches no extra casualty tornadoes${why}.`;
  return `Rule B catches ${int(Math.abs(h))} ${h > 0 ? "more" : "fewer"} casualty tornadoes and flags ${int(Math.abs(f))} ${f > 0 ? "more" : "fewer"} tornadoes than Rule A.`;
}

function recallTitle(rows) {
  const solid = rows.filter((d) => d.casualty_n >= MIN_N_FOR_CALLOUT && isNum(d.gap));
  if (!solid.length) return "Recall by decade (too few casualty tornadoes per decade to call a winner)";
  const bWins = solid.filter((d) => d.gap > TIE).length;
  const top = solid.reduce((m, d) => (d.gap > m.gap ? d : m));
  if (bWins === 0) return "Rule B adds no recall over Rule A in any decade at this threshold";
  const lead =
    bWins === solid.length
      ? "Rule B's recall edge holds in every decade"
      : `Rule B catches more casualty tornadoes in ${bWins} of ${solid.length} decades`;
  return `${lead}, widest in the ${top.decade}s (${signedPts(top.gap)})`;
}

function precisionTitle(rows) {
  const valid = rows.filter((d) => isNum(d.gap));
  if (!valid.length) return "Precision by state (no flagged tornadoes in this selection)";
  const costs = valid.filter((d) => d.gap < -TIE);
  const worst = valid.reduce((m, d) => (d.gap < m.gap ? d : m));
  const n = valid.length;
  const scope = n === 1 ? valid[0].state : `${costs.length} of the ${n} states`;
  if (!costs.length) return `Rule B costs no precision in ${n === 1 ? scope : `any of the ${n} states`}`;
  if (n === 1) return `In ${scope}, Rule B gives up ${pts(worst.gap)} pts of precision`;
  return `Rule B gives up precision in ${scope} with the most casualty tornadoes, most in ${worst.state} (${signedPts(worst.gap)})`;
}

// ── charts: Plotly grouped bars (one trace per rule) ──────────────────
// Same tooltip style as recall_plotly: white hover label, bold heading line,
// values in bold, plain-English gap vs the other rule and n on every bar.
const INK = "#1f2937";

function baseLayout(extra) {
  return {
    paper_bgcolor: "rgba(0,0,0,0)",
    plot_bgcolor: "rgba(0,0,0,0)",
    font: { family: "system-ui, sans-serif", size: 12, color: "#4B5563" },
    barmode: "group",
    bargap: 0.22,
    bargroupgap: 0.06,
    legend: { orientation: "h", x: 0, y: 1.02, yanchor: "bottom", font: { size: 12 } },
    hoverlabel: { bgcolor: "#fff", bordercolor: "#d1d5db", font: { color: INK } },
    ...extra,
  };
}

const plotConfig = { displayModeBar: false, responsive: true };

// rows -> one bar trace per rule. `custom(r, rule)` gives the trace-specific
// customdata; every bar gets its gap vs the OTHER rule (signed from its own view).
// Plain-English gap for tooltips: "4.2 percentage points higher than Rule A".
const gapText = (v, other) =>
  !isNum(v)
    ? "–"
    : Math.abs(v) < TIE
      ? `Same as ${other}`
      : `${pts(v)} percentage points ${v > 0 ? "higher" : "lower"} than ${other}`;

function ruleTraces(rows, { cat, orientation, valueA, valueB, custom, hovertemplate }) {
  return [
    { name: "Rule A", color: COLOR_A, val: valueA, sign: -1, rule: "a" },
    { name: "Rule B", color: COLOR_B, val: valueB, sign: 1, rule: "b" },
  ].map((t) => {
    const cats = rows.map(cat);
    const vals = rows.map((r) => r[t.val]);
    return {
      type: "bar",
      name: t.name,
      orientation,
      x: orientation === "h" ? vals : cats,
      y: orientation === "h" ? cats : vals,
      marker: { color: t.color },
      customdata: rows.map((r) => [t.name, gapText(isNum(r.gap) ? t.sign * r.gap : NaN, t.rule === "a" ? "Rule B" : "Rule A"), ...custom(r, t.rule)]),
      hovertemplate,
    };
  });
}

function PlotlyChart({ data, layout }) {
  const ref = useRef(null);
  useEffect(() => {
    if (ref.current) Plotly.react(ref.current, data, layout, plotConfig);
  }, [data, layout]);
  useEffect(() => () => ref.current && Plotly.purge(ref.current), []);
  return <div ref={ref} style={{ width: "100%" }} />;
}

function RecallChart({ rows }) {
  const data = useMemo(
    () =>
      ruleTraces(rows, {
        cat: (r) => `${r.decade}s`,
        orientation: "v",
        valueA: "rule_a",
        valueB: "rule_b",
        custom: (r, rule) => [int(rule === "a" ? r.a_hits : r.b_hits), int(r.casualty_n)],
        hovertemplate:
          "<b>%{x}, %{customdata[0]}</b><br>Share of casualty tornadoes caught: <b>%{y:.1%}</b>" +
          "<br><b>%{customdata[1]}</b>" +
          "<br>Caught <b>%{customdata[2]}</b> of %{customdata[3]} casualty tornadoes<extra></extra>",
      }),
    [rows],
  );
  const layout = useMemo(
    () =>
      baseLayout({
        height: 300,
        margin: { l: 56, r: 12, t: 30, b: 36 },
        xaxis: { type: "category", fixedrange: true, ticks: "" },
        yaxis: {
          range: [0, 1],
          tickformat: ".0%",
          gridcolor: "#E5E7EB",
          zeroline: true,
          zerolinecolor: "#9CA3AF",
          title: { text: "Recall (share of casualty tornadoes flagged)", font: { size: 12 } },
          fixedrange: true,
        },
      }),
    [],
  );
  return <PlotlyChart data={data} layout={layout} />;
}

function PrecisionChart({ rows }) {
  const data = useMemo(
    () =>
      ruleTraces(rows, {
        cat: (r) => r.state,
        orientation: "h",
        valueA: "rule_a",
        valueB: "rule_b",
        custom: (r, rule) => [int(rule === "a" ? r.a_flagged : r.b_flagged), int(r.casualty_n)],
        hovertemplate:
          "<b>%{y}, %{customdata[0]}</b><br>Share of flagged tornadoes that hurt or killed someone: <b>%{x:.1%}</b>" +
          "<br><b>%{customdata[1]}</b>" +
          "<br>Tornadoes flagged: <b>%{customdata[2]}</b>" +
          "<br>Casualty tornadoes in the state: %{customdata[3]}<extra></extra>",
      }),
    [rows],
  );
  const layout = useMemo(
    () =>
      baseLayout({
        height: rows.length * 30 + 90,
        margin: { l: 44, r: 12, t: 30, b: 52 },
        xaxis: {
          rangemode: "tozero",
          tickformat: ".0%",
          gridcolor: "#E5E7EB",
          zeroline: true,
          zerolinecolor: "#9CA3AF",
          title: { text: "Precision (share of flagged tornadoes with casualties)", font: { size: 12 } },
          fixedrange: true,
        },
        // Query order is biggest Rule B precision cost first; reversed puts it at the top.
        yaxis: { type: "category", autorange: "reversed", fixedrange: true, ticks: "", automargin: true },
        legend: { orientation: "h", x: 0, y: 1.02, yanchor: "bottom", font: { size: 12 }, traceorder: "normal" },
      }),
    [rows.length],
  );
  return <PlotlyChart data={data} layout={layout} />;
}

// ── pieces ────────────────────────────────────────────────────────────
const muted = { color: "var(--dash-muted, #6b7280)" };
const card = {
  border: "1px solid var(--dash-border, #e4e6eb)",
  borderRadius: "var(--dash-radius, 8px)",
  background: "var(--dash-panel-bg, #fff)",
  color: "#1f2937", // panel surface stays light in both themes
  padding: "14px 16px",
};

function ThresholdSlider() {
  const { value, set, spec } = useGiven("RULE_B_MIN_MILES");
  const min = Number(spec?.tags?.range_min ?? 1);
  const max = Number(spec?.tags?.range_max ?? 40);
  const committed = isNum(Number(value)) && value !== "" && value != null ? Number(value) : 10;
  const [draft, setDraft] = useState(committed);
  useEffect(() => setDraft(committed), [committed]);
  const commit = () => {
    if (draft !== committed) set(draft);
  };
  return (
    <div style={{ minWidth: 220 }}>
      <div style={{ fontSize: 12, ...muted, marginBottom: 4 }}>
        Rule B path threshold: <strong style={{ color: "var(--dash-fg, #333)" }}>≥ {draft} mi</strong>
        {draft === 10 ? " (model default)" : ""}
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={1}
        value={draft}
        aria-label="Rule B path-length threshold in miles"
        style={{ width: "100%", accentColor: COLOR_B }}
        onChange={(e) => setDraft(Number(e.target.value))}
        onMouseUp={commit}
        onTouchEnd={commit}
        onKeyUp={commit}
      />
    </div>
  );
}

function RuleRow({ label, sub, color, value, n }) {
  return (
    <div style={{ display: "grid", gridTemplateColumns: "1fr auto", alignItems: "baseline", gap: 8, marginTop: 6 }}>
      <div>
        <span style={{ display: "inline-block", width: 10, height: 10, borderRadius: 2, background: color, marginRight: 6 }} />
        <strong>{label}</strong> <span style={{ fontSize: 12, color: "#6b7280" }}>{sub}</span>
      </div>
      <div style={{ textAlign: "right" }}>
        <span style={{ fontSize: 22, fontWeight: 650, color, fontVariantNumeric: "tabular-nums" }}>{value}</span>
        <div style={{ fontSize: 11, color: "#6b7280" }}>{n}</div>
      </div>
    </div>
  );
}

function KpiCard({ title, question, a, b, gap, verdict, aN, bN }) {
  return (
    <div style={card}>
      <div style={{ fontSize: 13, fontWeight: 650, textTransform: "uppercase", letterSpacing: 0.4 }}>{title}</div>
      <div style={{ fontSize: 12, color: "#6b7280", marginBottom: 4 }}>{question}</div>
      <RuleRow label="Rule A" sub="EF2+" color={COLOR_A} value={a} n={aN} />
      <RuleRow label="Rule B" sub="EF2+ or long path" color={COLOR_B} value={b} n={bN} />
      <div style={{ borderTop: "1px solid #e5e7eb", marginTop: 10, paddingTop: 8, display: "flex", justifyContent: "space-between", fontSize: 13 }}>
        <span style={{ color: "#6b7280" }}>B − A</span>
        <span style={{ fontWeight: 650, fontVariantNumeric: "tabular-nums" }}>
          {gap} <span style={{ fontWeight: 400, color: "#6b7280" }}>{verdict}</span>
        </span>
      </div>
    </div>
  );
}

const verdictOf = (g) => (!isNum(g) ? "" : Math.abs(g) < TIE ? "(tie)" : g > 0 ? "(B better)" : "(A better)");

function ChartCard({ title, subtitle, loading, error, children }) {
  return (
    <div style={card}>
      <h3 style={{ margin: "0 0 2px", fontSize: 16, lineHeight: 1.3 }}>{title}</h3>
      <div style={{ fontSize: 12, color: "#6b7280", marginBottom: 8 }}>{subtitle}</div>
      {error ? <div style={{ color: "var(--dash-danger, #b91c1c)" }}>{String(error.message ?? error)}</div> : null}
      {loading ? <div style={{ fontSize: 12, color: "#6b7280" }}>Loading…</div> : children}
    </div>
  );
}

// ── the dashboard ─────────────────────────────────────────────────────
export default function Dashboard({ dashboard, givens }) {
  const kpi = useQuery({ query: "evaluation", givens });
  const decade = useQuery({ query: "recall_by_decade", givens });
  const states = useQuery({ query: "precision_top_states", givens });
  const { value: miles } = useGiven("RULE_B_MIN_MILES");
  const mi = miles != null && miles !== "" ? Number(miles) : 10;

  const k = kpi.rows?.[0];
  const decadeRows = decade.rows ?? [];
  const stateRows = states.rows ?? [];

  return (
    <div style={{ maxWidth: 1180, margin: "0 auto", padding: "20px 24px", fontFamily: "var(--dash-font)" }}>
      <div style={{ fontSize: 12, ...muted, textTransform: "uppercase", letterSpacing: 0.5 }}>{dashboard?.title}</div>
      <h1 style={{ margin: "4px 0 2px", fontSize: 24, lineHeight: 1.25 }}>{kpi.loading && !k ? "Comparing Rule A and Rule B…" : headline(k)}</h1>
      <div style={{ fontSize: 14, ...muted, marginBottom: 14 }}>
        {f1Note(k) ?? ""} Rule A flags EF2+ tornadoes; Rule B also flags any tornado with a path of {mi} mi or more.
        A "hit" is a flagged tornado that injured or killed someone. Unknown EF ratings are excluded.
      </div>

      <Controls>
        <Given name="STATE_PICK" />
        <Given name="YEAR_RANGE" />
        <ThresholdSlider />
      </Controls>

      {kpi.error ? <div style={{ color: "var(--dash-danger, #b91c1c)" }}>{String(kpi.error.message ?? kpi.error)}</div> : null}

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))", gap: 14, marginBottom: 10 }}>
        <KpiCard
          title="Precision"
          question="Of the tornadoes a rule flags, how many had casualties?"
          a={pct(k?.a_precision)}
          b={pct(k?.b_precision)}
          gap={signedPts(k?.precision_gap)}
          verdict={verdictOf(k?.precision_gap)}
          aN={`n = ${int(k?.a_flagged)} flagged`}
          bN={`n = ${int(k?.b_flagged)} flagged`}
        />
        <KpiCard
          title="Recall"
          question="Of the casualty tornadoes, how many did a rule flag?"
          a={pct(k?.a_recall)}
          b={pct(k?.b_recall)}
          gap={signedPts(k?.recall_gap)}
          verdict={verdictOf(k?.recall_gap)}
          aN={`${int(k?.a_hits)} of n = ${int(k?.casualty_n)} caught`}
          bN={`${int(k?.b_hits)} of n = ${int(k?.casualty_n)} caught`}
        />
        <KpiCard
          title="F1 score"
          question="Precision and recall combined (harmonic mean, 0–1)"
          a={f1fmt(k?.a_f1)}
          b={f1fmt(k?.b_f1)}
          gap={signedF1(k?.f1_gap)}
          verdict={verdictOf(k?.f1_gap)}
          aN={`n = ${int(k?.rated_n)} rated tornadoes`}
          bN={`n = ${int(k?.rated_n)} rated tornadoes`}
        />
      </div>

      {tradeOff(k) ? (
        <p style={{ margin: "0 0 16px", fontSize: 15, lineHeight: 1.5 }}>{tradeOff(k)}</p>
      ) : null}

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(420px, 1fr))", gap: 14 }}>
        <ChartCard
          title={decade.loading && !decadeRows.length ? "Recall by decade" : recallTitle(decadeRows)}
          subtitle="Recall by decade. Hover a bar for the gap vs the other rule and n. Decades with fewer than 30 casualty tornadoes are shown but not quoted in the title."
          loading={decade.loading && !decadeRows.length}
          error={decade.error}
        >
          <RecallChart rows={decadeRows} />
        </ChartCard>
        <ChartCard
          title={states.loading && !stateRows.length ? "Precision in the top 10 states" : precisionTitle(stateRows)}
          subtitle="Precision in the 10 states with the most casualty tornadoes, sorted by Rule B's precision cost (largest first)."
          loading={states.loading && !stateRows.length}
          error={states.error}
        >
          <PrecisionChart rows={stateRows} />
        </ChartCard>
      </div>
    </div>
  );
}
