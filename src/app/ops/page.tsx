import Link from "next/link";
import {
  ACTIVATION_WINDOW_DAYS,
  COMPLETION_SWEET_SPOT,
  KILL,
} from "@/health/framework";
import { PageHeader, Section } from "./_components/PageHeader";
import { archetypeLabel, STATE_STYLE } from "./_components/QueueCard";
import { FunnelChart, Kpi, TrendChart } from "./_components/charts";
import {
  MIN_TREND_JOINS,
  getCounts,
  getFunnel,
  getQueue,
  getTrend,
} from "./_data";

export const dynamic = "force-dynamic";

const pct = (n: number) => `${Math.round(n * 100)}%`;

export default function OverviewPage() {
  const funnel = getFunnel();
  const { points: trend, omitted } = getTrend();
  const counts = getCounts();
  const queue = getQueue().filter((a) => !a.override);

  const labels = trend.map((t, i) =>
    i === 0 || i === trend.length - 1 ? `wk ${t.weekSeed}` : "",
  );
  const firstImmature = trend.findIndex((t) => !t.maturedForRepeat);
  const provisionalFrom =
    firstImmature === -1 ? undefined : Math.max(0, firstImmature - 1);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Overview"
        lede="Four numbers doing four different jobs, and where people fall out between them. The challenge is not the product — the habit is."
      />

      <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Kpi
          role="North star"
          label="Repeat rate"
          value={pct(funnel.repeatRate)}
          tone="var(--purple)"
          spark={trend.map((t) => t.repeatRate)}
          detail="Came back for another challenge within a week of finishing. The only measure of habit formation."
        />
        <Kpi
          role="Kill trigger"
          label="Activation rate"
          value={pct(funnel.activationRate)}
          tone={
            funnel.activationRate < KILL.activationRate
              ? "var(--red)"
              : "var(--green)"
          }
          spark={trend.map((t) => t.activationRate)}
          threshold={KILL.activationRate}
          detail={`Made a real attempt within ${ACTIVATION_WINDOW_DAYS * 24}h. Below ${pct(KILL.activationRate)} the concept is broken, not the target.`}
        />
        <Kpi
          role="Diagnostic"
          label="Midpoint survival"
          value={pct(funnel.midpointSurvival)}
          tone="var(--sky)"
          spark={trend.map((t) => t.midpointSurvival)}
          detail="Still logging at the halfway mark. Low here means the duration is wrong, not the challenge."
        />
        <Kpi
          role="Diagnostic"
          label="Completion rate"
          value={pct(funnel.completionRate)}
          tone="var(--muted)"
          band={{
            min: COMPLETION_SWEET_SPOT.min,
            max: COMPLETION_SWEET_SPOT.max,
            actual: Math.min(1, funnel.completionRate),
          }}
          detail="Scored against a band, not maximised. Too high means nobody was stretched."
        />
      </section>

      <div className="grid gap-4 xl:grid-cols-2">
        <Section
          title="Where people fall out"
          lede="Each stage as a share of the joins above it. The biggest single drop is the thing to fix next."
        >
          <FunnelChart
            stages={[
              { label: "Joined", count: funnel.joins, tone: "var(--muted)" },
              {
                label: "Activated",
                count: funnel.activated,
                note: "started within 48h",
                tone: "var(--green)",
              },
              {
                label: "Survived midpoint",
                count: funnel.survivedMidpoint,
                note: "of those who started",
                tone: "var(--sky)",
              },
              {
                label: "Completed",
                count: funnel.completed,
                note: "of those that have ended",
                tone: "var(--muted)",
              },
            ]}
          />

          {/* Repeat is deliberately NOT the last bar of the funnel.
              It isn't nested in completion — people come back without
              finishing, and that is the entire thesis. Stacking it
              underneath would quietly assert that finishing is the
              path to returning, which is the belief this product
              exists to argue against. */}
          <div
            className="mt-5 border-t pt-4"
            style={{ borderColor: "var(--line)" }}
          >
            <div className="flex items-baseline justify-between text-xs">
              <span className="flex items-center gap-2">
                <span
                  className="h-1.5 w-1.5 rounded-full"
                  style={{
                    background: "var(--purple)",
                    boxShadow: "0 0 8px var(--purple)",
                  }}
                />
                Came back
                <span className="faint">north star</span>
              </span>
              <span className="mono">
                {funnel.repeated.toLocaleString()}
                <span className="muted ml-2">{pct(funnel.repeatRate)}</span>
              </span>
            </div>
            <p className="faint mt-2 text-[11px] leading-relaxed">
              Sits outside the funnel on purpose — {pct(funnel.repeatRate)} came
              back against {pct(funnel.completionRate)} who finished, so most
              returners never completed anything. Nesting this under
              &ldquo;completed&rdquo; would assert that finishing is how you
              earn a habit, which is the belief this product exists to argue
              against.
            </p>
          </div>
        </Section>

        <Section
          title="By week"
          lede="The dashed tail is real data that isn't ripe yet: repeat rate can't be observed until a challenge has ended and a re-join window has passed. Reading a dip there as a regression is the easiest mistake this page invites."
          aside={
            omitted > 0 ? (
              <span className="faint shrink-0 text-[11px]">
                {omitted} week{omitted === 1 ? "" : "s"} under {MIN_TREND_JOINS}{" "}
                joins omitted
              </span>
            ) : undefined
          }
        >
          <TrendChart
            labels={labels}
            series={[
              {
                key: "repeat",
                label: "Repeat",
                tone: "var(--purple)",
                values: trend.map((t) => t.repeatRate),
                provisionalFrom,
              },
              {
                key: "activation",
                label: "Activation",
                tone: "var(--green)",
                values: trend.map((t) => t.activationRate),
              },
              {
                key: "midpoint",
                label: "Midpoint",
                tone: "var(--sky)",
                values: trend.map((t) => t.midpointSurvival),
              },
              {
                key: "completion",
                label: "Completion",
                tone: "var(--muted)",
                values: trend.map((t) => t.completionRate),
              },
            ]}
          />
        </Section>
      </div>

      {/* A pointer into the queue, not a second copy of it. */}
      <Section
        title={`${counts.open} waiting on you`}
        lede="Ordered by urgency. Safety outranks everything, including a good score."
        aside={
          counts.open > 0 ? (
            <Link
              href="/ops/decisions"
              className="chip shrink-0"
              style={{
                borderColor: "rgba(96,165,250,.5)",
                color: "var(--sky)",
              }}
            >
              Open decisions →
            </Link>
          ) : undefined
        }
      >
        {queue.length === 0 ? (
          <p className="muted text-sm">
            Nothing to decide. Every archetype with enough data is behaving.
          </p>
        ) : (
          <ul className="space-y-2">
            {queue.slice(0, 5).map((a) => (
              <li key={a.archetypeKey}>
                <Link
                  href="/ops/decisions"
                  className="flex flex-wrap items-center gap-3 rounded-lg px-3 py-2.5 text-xs transition-colors hover:bg-[var(--panel-2)]"
                >
                  <span
                    className="h-1.5 w-1.5 shrink-0 rounded-full"
                    style={{ background: STATE_STYLE[a.verdict.state].dot }}
                  />
                  <span
                    className="w-24 shrink-0"
                    style={{ color: STATE_STYLE[a.verdict.state].dot }}
                  >
                    {STATE_STYLE[a.verdict.state].label}
                  </span>
                  <span className="shrink-0">
                    {archetypeLabel(a.archetypeKey)}
                  </span>
                  <span className="muted min-w-0 flex-1 truncate">
                    {a.verdict.reason}
                  </span>
                </Link>
              </li>
            ))}
            {queue.length > 5 && (
              <li className="muted px-3 text-xs">
                and {queue.length - 5} more —{" "}
                <Link
                  href="/ops/decisions"
                  className="underline underline-offset-2"
                >
                  see all
                </Link>
              </li>
            )}
          </ul>
        )}
      </Section>
    </div>
  );
}
