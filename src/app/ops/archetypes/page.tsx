import Link from "next/link";
import { COMPLETION_SWEET_SPOT, KILL } from "@/health/framework";
import { PageHeader } from "../_components/PageHeader";
import { STATE_STYLE, archetypeLabel } from "../_components/QueueCard";
import { Bar } from "../_components/charts";
import { getArchetypes } from "../_data";

export const dynamic = "force-dynamic";

const pct = (n: number) => `${Math.round(n * 100)}%`;

export default function ArchetypesPage() {
  const rows = getArchetypes();

  return (
    <div className="space-y-6">
      <PageHeader
        title="Archetypes"
        lede="The unit of analysis is mechanic × metric × difficulty. You don't retire one week's challenge in one city — one instance at n=50 is noise. You retire the pattern, once it has failed across cities and weeks."
        aside={
          <Link
            href="/ops/decisions"
            className="chip shrink-0"
            style={{ borderColor: "var(--accent)", color: "var(--accent)" }}
          >
            Take a decision →
          </Link>
        }
      />

      <section className="panel overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[880px] text-sm">
            <thead>
              <tr
                className="muted border-b text-left text-xs"
                style={{ borderColor: "var(--line)" }}
              >
                <th className="px-5 py-3 font-normal">Archetype</th>
                <th className="px-3 py-3 text-right font-normal">n</th>
                <th className="px-3 py-3 font-normal">
                  Activation
                  <span className="ml-1 opacity-60">kill&nbsp;trigger</span>
                </th>
                <th className="px-3 py-3 font-normal">Midpoint</th>
                <th className="px-3 py-3 font-normal">Completion</th>
                <th className="px-3 py-3 font-normal">
                  Repeat<span className="ml-1 opacity-60">north&nbsp;star</span>
                </th>
                <th className="px-5 py-3 font-normal">State</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((a) => {
                const f = a.funnel;
                const st = STATE_STYLE[a.verdict.state];
                const inBand =
                  f.completionRate >= COMPLETION_SWEET_SPOT.min &&
                  f.completionRate <= COMPLETION_SWEET_SPOT.max;
                return (
                  <tr
                    key={a.archetypeKey}
                    className="border-t transition-colors hover:bg-[var(--panel-2)]"
                    style={{ borderColor: "var(--line)" }}
                  >
                    <td className="px-5 py-3">
                      <div className="text-xs">
                        {archetypeLabel(a.archetypeKey)}
                      </div>
                      <div className="mono muted mt-0.5 text-[10px]">
                        {a.archetypeKey}
                        {!a.inGeneration && (
                          <span
                            className="ml-2 rounded px-1.5 py-0.5"
                            style={{ background: "var(--red)", color: "#000" }}
                          >
                            not generated
                          </span>
                        )}
                        {a.override && (
                          <span
                            className="ml-2 rounded px-1.5 py-0.5"
                            style={{
                              background: "var(--panel-2)",
                              color: "var(--blue)",
                            }}
                          >
                            override
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="mono px-3 py-3 text-right text-xs">
                      {f.joins}
                    </td>
                    <td className="w-28 px-3 py-3">
                      <div className="mono mb-1 text-xs">
                        {pct(f.activationRate)}
                      </div>
                      <Bar
                        value={f.activationRate}
                        tone={
                          f.activationRate < KILL.activationRate
                            ? "var(--red)"
                            : "var(--green)"
                        }
                      />
                    </td>
                    <td className="w-24 px-3 py-3">
                      <div className="mono mb-1 text-xs">
                        {pct(f.midpointSurvival)}
                      </div>
                      <Bar value={f.midpointSurvival} />
                    </td>
                    <td className="w-24 px-3 py-3">
                      <div className="mono mb-1 text-xs">
                        {pct(f.completionRate)}
                      </div>
                      <Bar
                        value={f.completionRate}
                        tone={inBand ? "var(--green)" : "var(--muted)"}
                      />
                    </td>
                    <td className="w-24 px-3 py-3">
                      <div className="mono mb-1 text-xs">
                        {pct(f.repeatRate)}
                      </div>
                      <Bar value={f.repeatRate} tone="var(--accent)" />
                    </td>
                    <td className="px-5 py-3">
                      <span
                        className="text-xs"
                        style={{ color: st.dot }}
                        title={a.verdict.reason}
                      >
                        {st.label}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      <p className="muted text-xs">
        Sorted by activation, worst first. Archetypes with no joins yet are
        omitted — they carry no evidence either way.
      </p>
    </div>
  );
}
