import React, { useEffect, useMemo, useState } from "react";
import { Controls, Given, useGiven, useQuery } from "@malloyyo/dashboard";

// Recall by state, drawn with plain React and useQuery (no chart library).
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

// ── chart: plain React (no chart library) ─────────────────────────────
const LABEL_W = 44;
const ROW_H = 18;

function Bars({ rows }) {
  const [hover, setHover] = useState(null); // { row, x, y } in px within the chart box
  const national = rows[0]?.national_recall;
  const ticks = [0, 0.25, 0.5, 0.75, 1];
  const at = (v) => `${Math.max(0, Math.min(1, v)) * 100}%`;
  return (
    <div style={{ position: "relative", fontSize: 12 }} onMouseLeave={() => setHover(null)}>
      <div style={{ position: "relative", marginLeft: LABEL_W }}>
        {/* gridlines + benchmark line, behind the bars */}
        {ticks.map((t) => (
          <div key={t} style={{ position: "absolute", left: at(t), top: 0, bottom: 0, borderLeft: "1px solid #E5E7EB" }} />
        ))}
        {isNum(national) ? (
          <div style={{ position: "absolute", left: at(national), top: 0, bottom: 0, borderLeft: `2px dashed ${INK}`, zIndex: 2 }} />
        ) : null}
        {rows.map((r) => (
          <div key={r.state} style={{ position: "relative", height: ROW_H, display: "flex", alignItems: "center" }}>
            <div style={{ position: "absolute", right: "100%", width: LABEL_W - 8, marginRight: 8, textAlign: "right", color: "#4B5563" }}>
              {r.state}
            </div>
            <div
              role="img"
              aria-label={`${r.state}: ranked ${r.rank_label}, recall ${pct(r.recall)}, ${signedPts(r.vs_average)} vs national, ${int(r.casualty_n)} casualty tornadoes`}
              style={{ height: ROW_H - 4, width: at(r.recall), background: r.below_average ? ACCENT : GRAY, borderRadius: "0 2px 2px 0", zIndex: 1, opacity: hover && hover.row !== r ? 0.55 : 1 }}
              onMouseMove={(e) => {
                const box = e.currentTarget.closest("[data-chart]").getBoundingClientRect();
                setHover({ row: r, x: e.clientX - box.left, y: e.clientY - box.top });
              }}
            />
          </div>
        ))}
        {/* x axis */}
        <div style={{ position: "relative", height: 18, borderTop: "1px solid #9CA3AF", marginTop: 2 }}>
          {ticks.map((t) => (
            <span key={t} style={{ position: "absolute", left: at(t), transform: "translateX(-50%)", top: 3, color: "#4B5563" }}>
              {Math.round(t * 100)}%
            </span>
          ))}
        </div>
        <div style={{ textAlign: "center", color: "#4B5563", marginTop: 4 }}>Recall (share of casualty tornadoes flagged)</div>
      </div>
      {hover ? (
        <div style={{ position: "absolute", left: Math.min(hover.x + 14, 9999), top: hover.y + 10, zIndex: 5, pointerEvents: "none", background: "#fff", border: "1px solid #d1d5db", borderRadius: 6, boxShadow: "0 2px 8px rgba(0,0,0,.12)", padding: "6px 9px", lineHeight: 1.5, whiteSpace: "nowrap" }}>
          <div style={{ fontWeight: 650 }}>{hover.row.state}</div>
          <div>Rank (by recall): <strong>{hover.row.rank_label}</strong></div>
          <div>Recall: <strong>{pct(hover.row.recall)}</strong></div>
          <div>vs national: <strong>{signedPts(hover.row.vs_average)}</strong> (national {pct(hover.row.national_recall)})</div>
          <div>Casualty tornadoes (n): <strong>{int(hover.row.casualty_n)}</strong>, {int(hover.row.hits)} flagged by Rule B</div>
        </div>
      ) : null}
    </div>
  );
}

export default function Dashboard({ dashboard, givens }) {
  const q = useQuery({ query: "state_recall", givens });
  return (
    <Frame dashboard={dashboard} q={q}>
      {(rows) => (
        <div data-chart style={{ position: "relative" }}>
          <Bars rows={rows} />
        </div>
      )}
    </Frame>
  );
}
