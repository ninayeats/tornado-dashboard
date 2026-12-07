import React, { useEffect, useMemo, useState } from "react";
import { Controls, Given, VegaChart, useGiven, useQuery } from "@malloyyo/dashboard";

// Recall by state, drawn with <VegaChart> (Vega-Lite).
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

// ── chart: Vega-Lite ──────────────────────────────────────────────────
const spec = {
  width: "container",
  height: { step: 18 },
  layer: [
    {
      mark: { type: "bar", cornerRadiusEnd: 2 },
      encoding: {
        y: { field: "state", type: "nominal", sort: "-x", title: null },
        x: {
          field: "recall",
          type: "quantitative",
          title: "Recall (share of casualty tornadoes flagged)",
          scale: { domain: [0, 1], zero: true },
          axis: { format: ".0%" },
        },
        color: {
          field: "below_average",
          type: "nominal",
          scale: { domain: [false, true], range: [GRAY, ACCENT] },
          legend: null,
        },
        // Every field here is a column returned by the state_recall query
        // (see the recall_by_state view in rule_eval.malloy). Bars are Rule B.
        tooltip: [
          { field: "state", type: "nominal", title: "State" },
          { field: "rule_a_recall", type: "quantitative", title: "Rule A recall", format: ".1%" },
          { field: "recall", type: "quantitative", title: "Rule B recall", format: ".1%" },
          { field: "b_vs_a_pts", type: "quantitative", title: "Rule B vs Rule A (pts)", format: "+.1f" },
          { field: "casualty_n", type: "quantitative", title: "n (casualty tornadoes)", format: "," },
        ],
      },
    },
    {
      mark: { type: "rule", strokeDash: [4, 3], color: INK, strokeWidth: 1.5 },
      encoding: { x: { aggregate: "min", field: "national_recall", type: "quantitative" } },
    },
  ],
  config: {
    view: { stroke: null },
    axis: { labelColor: "#4B5563", titleColor: "#4B5563", gridColor: "#E5E7EB", domainColor: "#9CA3AF", tickColor: "#9CA3AF" },
  },
};

// <VegaChart> gives Vega no tooltip handler, so Vega falls back to setting a
// native `title` attribute on the chart container, and the browser often never
// shows that inside the sandboxed dashboard frame. Vega still computes each
// bar's tooltip (from the spec's `tooltip` encoding above) and attaches the bar's
// scenegraph item to its SVG node as `__data__`, the same lookup Vega's own
// event handler uses. So: on mouse move, walk up from the hovered SVG node to
// that item and draw its tooltip ourselves; drop the native title so there is
// never a second tooltip.
function VegaWithTooltip({ spec, rows }) {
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
    setTip({ entries: Object.entries(item.tooltip), x, y: e.clientY - r.top, flip: x > r.width - 240 });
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
            color: INK,
          }}
        >
          {tip.entries.map(([k, v], i) =>
            i === 0 ? (
              <div key={k} style={{ fontWeight: 650 }}>{v}</div>
            ) : (
              <div key={k}>
                <span style={{ color: MUTED }}>{k}:</span> <strong>{v}</strong>
              </div>
            ),
          )}
        </div>
      ) : null}
    </div>
  );
}

export default function Dashboard({ dashboard, givens }) {
  const q = useQuery({ query: "state_recall", givens });
  return (
    <Frame dashboard={dashboard} q={q}>
      {(rows) => <VegaWithTooltip spec={spec} rows={rows} />}
    </Frame>
  );
}
