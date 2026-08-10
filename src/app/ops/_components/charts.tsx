/* Hand-rolled SVG. No chart library — every one of these is under
   forty lines, and the shapes here need to encode judgments a generic
   chart component would flatten: a completion band that is bad at BOTH
   ends, a north star whose most recent points are structurally
   incomplete, a threshold line that means "kill this". */

const pct = (n: number) => `${Math.round(n * 100)}%`;

export function Bar({ value, tone }: { value: number; tone?: string }) {
  const color = tone ?? "var(--sky)";
  return (
    <div
      className="h-1.5 w-full overflow-hidden rounded-full"
      style={{ background: "rgba(255,255,255,.06)" }}
    >
      <div
        className="h-full rounded-full"
        style={{
          width: `${Math.min(100, value * 100)}%`,
          background: color,
          boxShadow: `0 0 8px -1px ${color}`,
        }}
      />
    </div>
  );
}

export function Sparkline({
  values,
  tone = "var(--sky)",
  threshold,
  width = 120,
  height = 30,
}: {
  values: number[];
  tone?: string;
  /** Drawn as a dashed rule — for activation this is the kill line. */
  threshold?: number;
  width?: number;
  height?: number;
}) {
  if (values.length < 2) {
    return <div style={{ width, height }} />;
  }
  const pad = 3;
  const x = (i: number) => pad + (i / (values.length - 1)) * (width - pad * 2);
  const y = (v: number) =>
    height - pad - Math.max(0, Math.min(1, v)) * (height - pad * 2);

  const d = values.map((v, i) => `${i ? "L" : "M"}${x(i)},${y(v)}`).join(" ");

  return (
    <svg width={width} height={height} aria-hidden>
      {threshold !== undefined && (
        <line
          x1={pad}
          x2={width - pad}
          y1={y(threshold)}
          y2={y(threshold)}
          stroke="var(--red)"
          strokeWidth={1}
          strokeDasharray="3 3"
          opacity={0.7}
        />
      )}
      <path d={d} fill="none" stroke={tone} strokeWidth={1.75} />
      <circle
        cx={x(values.length - 1)}
        cy={y(values[values.length - 1])}
        r={2.5}
        fill={tone}
      />
    </svg>
  );
}

export type Series = {
  key: string;
  label: string;
  tone: string;
  values: number[];
  /** Dashed after this index — data that exists but isn't ripe yet. */
  provisionalFrom?: number;
};

/** Multi-series trend over weeks. */
export function TrendChart({
  series,
  labels,
  height = 180,
}: {
  series: Series[];
  labels: string[];
  height?: number;
}) {
  const n = labels.length;
  if (n < 2)
    return (
      <p className="muted text-xs">
        Not enough weeks of data yet to draw a trend.
      </p>
    );

  const w = 100; // viewBox units; the SVG scales to its container
  const padL = 6;
  const padR = 2;
  const padT = 4;
  const padB = 12;

  const x = (i: number) => padL + (i / (n - 1)) * (w - padL - padR);
  const y = (v: number) =>
    padT + (1 - Math.max(0, Math.min(1, v))) * (height - padT - padB);

  return (
    <div>
      <svg
        viewBox={`0 0 ${w} ${height}`}
        preserveAspectRatio="none"
        className="w-full"
        style={{ height }}
      >
        {[0, 0.25, 0.5, 0.75, 1].map((g) => (
          <line
            key={g}
            x1={padL}
            x2={w - padR}
            y1={y(g)}
            y2={y(g)}
            stroke="var(--line)"
            strokeWidth={0.3}
          />
        ))}

        {series.map((s) => {
          const solidTo =
            s.provisionalFrom === undefined ? n - 1 : s.provisionalFrom;
          const solid = s.values
            .slice(0, solidTo + 1)
            .map((v, i) => `${i ? "L" : "M"}${x(i)},${y(v)}`)
            .join(" ");
          const dashed = s.values
            .slice(solidTo)
            .map((v, i) => `${i ? "L" : "M"}${x(i + solidTo)},${y(v)}`)
            .join(" ");
          return (
            <g key={s.key}>
              <path
                d={solid}
                fill="none"
                stroke={s.tone}
                strokeWidth={0.8}
                vectorEffect="non-scaling-stroke"
              />
              {solidTo < n - 1 && (
                <path
                  d={dashed}
                  fill="none"
                  stroke={s.tone}
                  strokeWidth={0.8}
                  strokeDasharray="2 2"
                  vectorEffect="non-scaling-stroke"
                />
              )}
            </g>
          );
        })}
      </svg>

      <div className="muted mt-1 flex justify-between text-[10px]">
        {labels.map((l, i) => (
          <span key={i}>{l}</span>
        ))}
      </div>

      <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-[11px]">
        {series.map((s) => {
          /* Quote the last RIPE point, not the last point. A series
             whose tail is structurally incomplete would otherwise
             advertise "Repeat 0%" — the precise misreading the dashed
             tail exists to prevent, printed in the legend as a fact. */
          const idx =
            s.provisionalFrom !== undefined
              ? s.provisionalFrom
              : s.values.length - 1;
          const stale = idx !== s.values.length - 1;
          return (
            <span key={s.key} className="flex items-center gap-1.5">
              <span
                className="inline-block h-0.5 w-4 rounded"
                style={{ background: s.tone }}
              />
              <span className="muted">{s.label}</span>
              <span className="mono">{pct(s.values[idx] ?? 0)}</span>
              {stale && (
                <span className="faint" title="last week ripe enough to read">
                  ripe
                </span>
              )}
            </span>
          );
        })}
      </div>
    </div>
  );
}

/** The funnel, drawn as what it is: each stage a share of the one
 *  before it, so the drop that matters is visible rather than inferred
 *  from four percentages of the same denominator. */
export function FunnelChart({
  stages,
}: {
  stages: { label: string; count: number; note?: string; tone: string }[];
}) {
  const top = Math.max(1, stages[0]?.count ?? 1);

  return (
    <div className="space-y-2.5">
      {stages.map((s, i) => {
        const prev = i === 0 ? s.count : stages[i - 1].count;
        const stepDrop = prev > 0 ? 1 - s.count / prev : 0;
        return (
          <div key={s.label}>
            <div className="flex items-baseline justify-between text-xs">
              <span>
                {s.label}
                {s.note && <span className="muted ml-2">{s.note}</span>}
              </span>
              <span className="mono">
                {s.count.toLocaleString()}
                <span className="muted ml-2">{pct(s.count / top)}</span>
              </span>
            </div>
            <div className="mt-1 h-5 w-full overflow-hidden rounded bg-[var(--panel-2)]">
              <div
                className="h-full rounded"
                style={{
                  width: `${(s.count / top) * 100}%`,
                  background: s.tone,
                  opacity: 0.85,
                }}
              />
            </div>
            {i > 0 && stepDrop > 0 && (
              <div className="muted mt-0.5 text-[10px]">
                −{pct(stepDrop)} from the step above
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

export function SegmentBars({
  rows,
  threshold,
}: {
  rows: { label: string; value: number; n: number }[];
  threshold?: number;
}) {
  return (
    <div className="space-y-2">
      {rows.map((r) => (
        <div key={r.label} className="flex items-center gap-3 text-xs">
          <span className="w-28 shrink-0 truncate">{r.label}</span>
          <div className="relative flex-1">
            <Bar
              value={r.value}
              tone={
                threshold !== undefined && r.value < threshold
                  ? "var(--red)"
                  : "var(--sky)"
              }
            />
            {threshold !== undefined && (
              <span
                className="absolute top-[-2px] h-2.5 w-px"
                style={{
                  left: `${threshold * 100}%`,
                  background: "var(--muted)",
                }}
              />
            )}
          </div>
          <span className="mono w-10 shrink-0 text-right">{pct(r.value)}</span>
          <span className="muted mono w-14 shrink-0 text-right">n={r.n}</span>
        </div>
      ))}
    </div>
  );
}

export function Histogram({ buckets }: { buckets: number[] }) {
  const max = Math.max(1, ...buckets);
  return (
    <div className="flex h-10 items-end gap-[2px]">
      {buckets.map((b, i) => (
        <div
          key={i}
          title={`${i * 10}–${i * 10 + 10}% of target: ${b} days`}
          className="w-full rounded-sm"
          style={{
            height: `${Math.max(6, (b / max) * 100)}%`,
            background:
              i < 5
                ? "rgba(255,255,255,.09)"
                : i < 9
                  ? "var(--sky)"
                  : "var(--gold)",
          }}
        />
      ))}
    </div>
  );
}

/** A KPI tile. `band` renders a target RANGE rather than a bar, for
 *  completion — the one metric here where more is not better. */
export function Kpi({
  role,
  label,
  value,
  detail,
  tone,
  spark,
  threshold,
  band,
}: {
  role: string;
  label: string;
  value: string;
  detail: string;
  tone: string;
  spark?: number[];
  threshold?: number;
  band?: { min: number; max: number; actual: number };
}) {
  return (
    <div className="panel flex flex-col p-4">
      <div className="flex items-center gap-1.5">
        <span
          className="h-1.5 w-1.5 rounded-full"
          style={{ background: tone, boxShadow: `0 0 8px ${tone}` }}
        />
        <span className="eyebrow" style={{ color: tone }}>
          {role}
        </span>
      </div>
      <div className="muted mt-2 text-xs">{label}</div>
      <div className="num mt-1 text-[1.75rem] leading-none font-semibold">
        {value}
      </div>

      {band ? (
        <div className="mt-3.5">
          <div
            className="relative h-1.5 w-full rounded-full"
            style={{ background: "rgba(255,255,255,.06)" }}
          >
            <div
              className="absolute h-1.5 rounded-full"
              style={{
                left: `${band.min * 100}%`,
                width: `${(band.max - band.min) * 100}%`,
                background: "rgba(34,197,94,.32)",
              }}
            />
            <div
              className="absolute top-[-3px] h-3 w-0.5 rounded"
              style={{
                left: `${band.actual * 100}%`,
                background: "var(--text)",
                boxShadow: "0 0 6px rgba(255,255,255,.6)",
              }}
            />
          </div>
          <div className="faint mt-1.5 text-[10px]">
            healthy band {pct(band.min)}–{pct(band.max)}
          </div>
        </div>
      ) : (
        spark && (
          <div className="mt-2.5">
            <Sparkline values={spark} tone={tone} threshold={threshold} />
          </div>
        )
      )}

      <div className="faint mt-auto pt-3 text-[11px] leading-relaxed">
        {detail}
      </div>
    </div>
  );
}
