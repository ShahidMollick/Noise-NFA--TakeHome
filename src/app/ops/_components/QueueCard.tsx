import { MECHANIC_BY_ID } from "@/domain/mechanics";
import { METRIC_META } from "@/domain/policy";
import type { MechanicId, MetricId } from "@/domain/types";
import type { ArchetypeHealth } from "@/health/compute";
import { KILL, type OperatorState } from "@/health/framework";
import { DecisionActions } from "./DecisionActions";
import { Histogram } from "./charts";

const pct = (n: number) => `${Math.round(n * 100)}%`;

export const STATE_STYLE: Record<
  OperatorState,
  { dot: string; label: string }
> = {
  review: { dot: "var(--amber)", label: "Review — safety" },
  retire: { dot: "var(--red)", label: "Retire" },
  tune: { dot: "var(--amber)", label: "Tune" },
  promote: { dot: "var(--green)", label: "Promote" },
  keep: { dot: "var(--muted)", label: "Keep" },
};

/* Which actions are worth offering for a given verdict. A queue that
   shows every action on every row is a menu, and a menu is what an
   operator has to think their way through at 9am on a Monday. */
export const OFFERS: Record<
  OperatorState,
  ("force_retire" | "force_keep" | "promote" | "demote" | "acknowledge_safety")[]
> = {
  review: ["acknowledge_safety", "force_retire"],
  retire: ["force_retire", "force_keep"],
  tune: ["demote", "force_retire"],
  promote: ["promote", "demote"],
  keep: ["promote", "demote", "force_retire"],
};

/** Human-readable archetype. The key is still shown, small, because an
 *  operator will want to grep for it — but it shouldn't be the first
 *  thing they have to decode. */
export function archetypeLabel(key: string): string {
  const [mech, metric, difficulty] = key.split(":");
  return [
    MECHANIC_BY_ID[mech as MechanicId]?.label ?? mech,
    METRIC_META[metric as MetricId]?.label ?? metric,
    difficulty,
  ].join(" · ");
}

export function QueueCard({ a }: { a: ArchetypeHealth }) {
  const st = STATE_STYLE[a.verdict.state];

  return (
    <div
      className="rounded-xl border p-4"
      style={{
        borderColor: a.inGeneration ? "var(--line)" : "var(--red)",
        background: "var(--panel-2)",
      }}
    >
      <div className="flex flex-wrap items-center gap-3">
        <span
          className="h-2 w-2 shrink-0 rounded-full"
          style={{ background: st.dot }}
        />
        <span className="text-sm font-medium" style={{ color: st.dot }}>
          {st.label}
        </span>
        <span className="text-sm">{archetypeLabel(a.archetypeKey)}</span>
        <span className="muted mono text-[10px]">{a.archetypeKey}</span>
        <span className="muted ml-auto text-xs">
          {a.instances} instance{a.instances === 1 ? "" : "s"} ·{" "}
          {a.cities.join(", ")}
        </span>
      </div>

      <p className="mt-2 text-sm">{a.verdict.reason}</p>
      <p className="muted mt-1 text-sm">→ {a.verdict.action}</p>

      <div className="mt-3 grid gap-4 sm:grid-cols-2">
        <div>
          <div className="muted mb-1.5 text-xs">
            Per city tier — no kill decision on the aggregate alone
          </div>
          <div className="flex flex-wrap gap-3 text-xs">
            {Object.entries(a.byTier).map(([tier, v]) => (
              <span key={tier} className="mono">
                {tier}{" "}
                <span
                  style={{
                    color:
                      v.activationRate < KILL.activationRate
                        ? "var(--red)"
                        : "var(--green)",
                  }}
                >
                  {pct(v.activationRate)}
                </span>{" "}
                <span className="muted">(n={v.joins})</span>
              </span>
            ))}
          </div>
        </div>
        <div>
          <div className="muted mb-1.5 text-xs">
            % of target achieved — shape, not average
          </div>
          <Histogram buckets={a.funnel.pctOfTargetHistogram} />
        </div>
      </div>

      <DecisionActions
        archetypeKey={a.archetypeKey}
        current={a.override?.decision ?? null}
        note={a.override?.note ?? null}
        offer={OFFERS[a.verdict.state]}
      />
    </div>
  );
}
