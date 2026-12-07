import React, { useEffect, useState } from "react";
import { Controls, Given, VegaChart, useGiven, useQuery } from "@malloyyo/dashboard";

// Layout for dashboards/evaluation.malloy. Every number comes from a query in
// that file; this component only arranges it, words the takeaways and draws
// the charts. One consistent colour per rule everywhere: Rule A neutral gray,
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

// ── chart specs (wide rows from Malloy, folded to one bar per rule) ───
function foldFor(nExpr) {
  return [
    { fold: ["rule_a", "rule_b"], as: ["rule_key", "value"] },
    { calculate: "datum.rule_key === 'rule_a' ? 'Rule A' : 'Rule B'", as: "Rule" },
    // Gap vs the OTHER rule, in percentage points, signed from this bar's view.
    { calculate: "(datum.rule_key === 'rule_a' ? -datum.gap : datum.gap) * 100", as: "gap_vs_other_pts" },
    { calculate: nExpr, as: "n_for_rule" },
  ];
}

const colorEnc = {
  field: "Rule",
  type: "nominal",
  scale: { domain: ["Rule A", "Rule B"], range: [COLOR_A, COLOR_B] },
  legend: { orient: "top", title: null, labelFontSize: 12 },
};

const baseConfig = {
  view: { stroke: null },
  axis: { labelColor: "#4B5563", titleColor: "#4B5563", gridColor: "#E5E7EB", domainColor: "#9CA3AF", tickColor: "#9CA3AF" },
};

const recallSpec = {
  width: "container",
  height: 260,
  transform: foldFor("datum.rule_key === 'rule_a' ? datum.a_hits : datum.b_hits"),
  mark: { type: "bar", cornerRadiusEnd: 2 },
  encoding: {
    x: { field: "decade", type: "ordinal", title: null, axis: { labelExpr: "datum.label + 's'", labelAngle: 0 } },
    xOffset: { field: "Rule" },
    y: {
      field: "value",
      type: "quantitative",
      title: "Recall (share of casualty tornadoes flagged)",
      axis: { format: ".0%" },
      scale: { zero: true, domain: [0, 1] },
    },
    color: colorEnc,
    tooltip: [
      { field: "decade", type: "ordinal", title: "Decade" },
      { field: "Rule", type: "nominal" },
      { field: "value", type: "quantitative", title: "Recall", format: ".1%" },
      { field: "gap_vs_other_pts", type: "quantitative", title: "Gap vs other rule (pts)", format: "+.1f" },
      { field: "n_for_rule", type: "quantitative", title: "Casualty tornadoes caught", format: "," },
      { field: "casualty_n", type: "quantitative", title: "n (casualty tornadoes)", format: "," },
    ],
  },
  config: baseConfig,
};

const precisionSpec = {
  width: "container",
  height: { step: 13 },
  transform: foldFor("datum.rule_key === 'rule_a' ? datum.a_flagged : datum.b_flagged"),
  mark: { type: "bar", cornerRadiusEnd: 2 },
  encoding: {
    // Row order comes from the query (biggest precision cost for Rule B first).
    y: { field: "state", type: "nominal", title: null, sort: { field: "gap", op: "min", order: "ascending" } },
    yOffset: { field: "Rule" },
    x: {
      field: "value",
      type: "quantitative",
      title: "Precision (share of flagged tornadoes with casualties)",
      axis: { format: ".0%" },
      scale: { zero: true },
    },
    color: colorEnc,
    tooltip: [
      { field: "state", type: "nominal", title: "State" },
      { field: "Rule", type: "nominal" },
      { field: "value", type: "quantitative", title: "Precision", format: ".1%" },
      { field: "gap_vs_other_pts", type: "quantitative", title: "Gap vs other rule (pts)", format: "+.1f" },
      { field: "n_for_rule", type: "quantitative", title: "n (tornadoes flagged by this rule)", format: "," },
      { field: "casualty_n", type: "quantitative", title: "Casualty tornadoes in state", format: "," },
    ],
  },
  config: baseConfig,
};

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

// <VegaChart> gives Vega no tooltip handler, so Vega falls back to a native
// `title` attribute on the chart container, which the browser often never shows
// inside the sandboxed dashboard frame. Vega still computes each bar's tooltip
// (from the spec's `tooltip` encoding) and attaches the bar's scenegraph item to
// its SVG node as `__data__`, the same lookup Vega's own event handler uses. So:
// on mouse move, walk up from the hovered SVG node to that item and draw its
// tooltip ourselves; drop the native title so there is never a second tooltip.
// headingFirst: show the first tooltip entry's value as a bold heading.
function VegaWithTooltip({ spec, rows, headingFirst = true }) {
  const [tip, setTip] = useState(null); // { entries, x, y, flip }
  const onMove = (e) => {
    const box = e.currentTarget;
    box.querySelectorAll("[title]").forEach((n) => n.removeAttribute("title"));
    let el = e.target;
    let item = null;
    while (el && el !== box) {
      if (el.__data__ && el.__data__.tooltip) {
        item = el.__data__;
        break;
      }
      el = el.parentNode;
    }
    if (!item) return setTip(null);
    const r = box.getBoundingClientRect();
    const x = e.clientX - r.left;
    setTip({ entries: Object.entries(item.tooltip), x, y: e.clientY - r.top, flip: x > r.width - 260 });
  };
  return (
    <div style={{ position: "relative" }} onMouseMove={onMove} onMouseLeave={() => setTip(null)}>
      <VegaChart spec={spec} data={rows} />
      {tip ? (
        <div
          role="tooltip"
          style={{
            position: "absolute",
            top: tip.y + 12,
            left: tip.flip ? undefined : tip.x + 14,
            right: tip.flip ? `calc(100% - ${tip.x - 14}px)` : undefined,
            zIndex: 5,
            pointerEvents: "none",
            background: "#fff",
            border: "1px solid #d1d5db",
            borderRadius: 6,
            boxShadow: "0 2px 8px rgba(0,0,0,.12)",
            padding: "6px 9px",
            fontSize: 12,
            lineHeight: 1.5,
            whiteSpace: "nowrap",
            color: "#1f2937",
          }}
        >
          {tip.entries.map(([k, v], i) =>
            headingFirst && i === 0 ? (
              <div key={k} style={{ fontWeight: 650 }}>{v}</div>
            ) : (
              <div key={k}>
                <span style={{ color: "#6b7280" }}>{k}:</span> <strong>{v}</strong>
              </div>
            ),
          )}
        </div>
      ) : null}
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

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))", gap: 14, marginBottom: 14 }}>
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

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(420px, 1fr))", gap: 14 }}>
        <ChartCard
          title={decade.loading && !decadeRows.length ? "Recall by decade" : recallTitle(decadeRows)}
          subtitle="Recall by decade. Hover a bar for the gap vs the other rule and n. Decades with fewer than 30 casualty tornadoes are shown but not quoted in the title."
          loading={decade.loading && !decadeRows.length}
          error={decade.error}
        >
          <VegaWithTooltip spec={recallSpec} rows={decadeRows} headingFirst={false} />
        </ChartCard>
        <ChartCard
          title={states.loading && !stateRows.length ? "Precision in the top 10 states" : precisionTitle(stateRows)}
          subtitle="Precision in the 10 states with the most casualty tornadoes, sorted by Rule B's precision cost (largest first)."
          loading={states.loading && !stateRows.length}
          error={states.error}
        >
          <VegaWithTooltip spec={precisionSpec} rows={stateRows} />
        </ChartCard>
      </div>
    </div>
  );
}
