import type { MetricId } from "@/domain/types";
import { describeQualifyingFloor } from "@/health/activation";
import {
  ACTIVATION_PCT_THRESHOLD,
  ACTIVATION_WINDOW_DAYS,
  COMPLETION_SWEET_SPOT,
  GUARDRAIL,
  HEALTH_WEIGHTS,
  KILL,
} from "@/health/framework";
import { PageHeader, Section } from "../_components/PageHeader";
import { getProvenance } from "../_data";

export const dynamic = "force-dynamic";

const pct = (n: number) => `${Math.round(n * 100)}%`;

/* The definitions live on the screen that acts on them. A dashboard
   whose thresholds are documented somewhere else is a dashboard whose
   thresholds nobody checks. */
export default function FrameworkPage() {
  const provenance = getProvenance();

  return (
    <div className="space-y-6">
      <PageHeader
        title="Framework"
        lede="What every number on this console means, and the constants behind it. All of these are named values in src/health/framework.ts, not magic numbers buried in a function — they are product judgments and should be arguable in review."
      />

      <Section title="The reframe: the challenge is not the product, the habit is">
        <p className="muted max-w-3xl text-sm">
          Challenges are the free foundation that builds a daily habit before
          any paywall appears. So a challenge with 90% completion and no repeat
          joins is a <strong>failure</strong> — it entertained someone for a
          week and returned them to baseline. A challenge with 55% completion
          and 70% repeat is a triumph. Everything below follows from that,
          including why{" "}
          <strong style={{ color: "var(--accent)" }}>repeat rate</strong> is the
          north star and completion carries the least weight.
        </p>
        <div className="mt-4 flex flex-wrap gap-2 text-xs">
          {Object.entries(HEALTH_WEIGHTS).map(([k, v]) => (
            <span key={k} className="chip mono">
              {k.replace(/([A-Z])/g, " $1").toLowerCase()} {v}
            </span>
          ))}
        </div>
      </Section>

      <div className="grid gap-4 xl:grid-cols-2">
        <Section title="The single kill condition">
          <p className="muted text-sm">
            Activation below <strong>{pct(KILL.activationRate)}</strong> at n ≥{" "}
            <strong>{KILL.minJoins}</strong>, holding across ≥
            {KILL.minCityTiers} city tiers and ≥{KILL.minWeekInstances} weeks.
          </p>
          <table className="mt-4 w-full text-xs">
            <tbody className="muted">
              {[
                ["Low joins", "the pitch is wrong", "re-pitch"],
                [
                  "Low completion, healthy activation",
                  "the target is wrong",
                  "tune the number",
                ],
                [
                  "Low midpoint survival",
                  "the duration is wrong",
                  "shorten it",
                ],
                ["Low activation", "the concept is broken", "kill"],
              ].map(([sym, diag, act], i, arr) => (
                <tr
                  key={sym}
                  style={{
                    color: i === arr.length - 1 ? "var(--red)" : undefined,
                  }}
                >
                  <td className="py-1 pr-3">{sym}</td>
                  <td className="py-1 pr-3">{diag}</td>
                  <td className="py-1">→ {act}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="muted mt-3 text-xs">
            Activation failure is the only signal that condemns the challenge
            itself: people joined, so the pitch worked, and then could not
            start. You cannot tune your way out of that. And no kill decision
            is taken on aggregate data alone — a challenge can thrive in
            Bengaluru and die in Indore, and killing on the aggregate deletes
            something that works for half the user base.
          </p>
        </Section>

        <Section title="Activation, defined exactly">
          <pre
            className="mono overflow-x-auto rounded-lg p-3 text-[11px]"
            style={{ background: "var(--panel-2)" }}
          >
            {`ACTIVATED := ∃ a qualifying day within ${ACTIVATION_WINDOW_DAYS * 24}h of
             max(join, challenge_start)`}
          </pre>
          <p className="muted mt-3 text-xs">
            The threshold is {pct(ACTIVATION_PCT_THRESHOLD)}, not 100% —
            activation asks &ldquo;could they start?&rdquo;, not &ldquo;did
            they succeed?&rdquo;. Requiring 100% collapses it into completion
            and destroys its diagnostic value. The window runs from{" "}
            <span className="mono">max(join, start)</span> so someone who joins
            three days early isn&apos;t scored as failed-to-start.
          </p>
          <p className="muted mt-3 text-xs">
            A phone logs steps whether or not you joined anything, so the
            qualifying floor is metric-specific and measured up from a normal
            day rather than up from zero:
          </p>
          <ul className="muted mt-2 space-y-1.5 text-[11px]">
            {(
              [
                "steps",
                "active_minutes",
                "sleep_hours",
                "workouts_logged",
              ] as MetricId[]
            ).map((m) => (
              <li key={m}>
                <span className="mono" style={{ color: "var(--text)" }}>
                  {m}
                </span>{" "}
                — {describeQualifyingFloor(m)}
              </li>
            ))}
          </ul>
        </Section>

        <Section title="Guardrails on the optimiser">
          <p className="muted text-sm">
            The generator is reweighted by these outcomes, so it will cheat if
            allowed.
          </p>
          <ul className="muted mt-3 space-y-2 text-xs">
            <li>
              <strong style={{ color: "var(--amber)" }}>Too easy.</strong>{" "}
              Activation above {pct(GUARDRAIL.tooEasyActivation)} with
              completion above {pct(GUARDRAIL.tooEasyCompletion)} is demoted,
              not celebrated. Otherwise the generator learns that trivially
              easy challenges maximise activation: 100% activation, zero habit
              value.
            </li>
            <li>
              <strong style={{ color: "var(--red)" }}>Overshoot.</strong> More
              than {pct(GUARDRAIL.overshootParticipantRate)} of participants
              exceeding target by {GUARDRAIL.overshootMultiple}× on{" "}
              {GUARDRAIL.overshootDaysToFlag}+ days raises a safety review that
              outranks every other state and pauses generation until a human
              clears it.
            </li>
          </ul>
        </Section>

        <Section title="Completion is a band, not a maximum">
          <p className="muted text-sm">
            Scored against {pct(COMPLETION_SWEET_SPOT.min)}–
            {pct(COMPLETION_SWEET_SPOT.max)}. Both ends are failures: too low
            means the target is out of reach, too high means no habit was
            built.
          </p>
          <p className="muted mt-3 text-xs">
            The console shows the <em>distribution</em> of % of target, not
            just the median, because the same median means opposite things. A
            median of 70% in a tight cluster says &ldquo;target ~30% too high,
            lower it&rdquo;. The same median split bimodally says &ldquo;the
            target is fine, it&apos;s mis-targeted at a segment that
            can&apos;t do it&rdquo;. Same number, opposite fix.
          </p>
        </Section>
      </div>

      <Section title="What this data is">
        <p className="muted text-sm">
          {provenance.simUsers.toLocaleString()} simulated and{" "}
          {provenance.realUsers} real participants, writing to the same tables.
          The simulation encodes assumptions about why challenges fail — social
          cold-start friction, competitive overexertion — and this framework
          then detects exactly those failures. That validates the plumbing, not
          the thesis. The thesis needs real users.
        </p>
        <p className="muted mt-3 text-xs">
          Deliberately not measured: joins as success, DAU, total minutes
          logged. All three go up when you do the wrong thing.
        </p>
      </Section>
    </div>
  );
}
