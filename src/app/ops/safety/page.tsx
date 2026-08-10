import { GUARDRAIL } from "@/health/framework";
import { PageHeader, Section } from "../_components/PageHeader";
import { QueueCard, archetypeLabel } from "../_components/QueueCard";
import { Bar } from "../_components/charts";
import { getArchetypes } from "../_data";

export const dynamic = "force-dynamic";

const pct = (n: number) => `${Math.round(n * 100)}%`;

/* ════════════════════════════════════════════════════════════════
   SAFETY

   Its own section rather than a row in a table, because the ordering
   rule that matters most is the one a combined view flattens: an
   overexertion signal outranks a good score. An archetype with a
   healthy repeat rate AND 18% of participants doubling their target is
   not a success with a caveat — it is a hold.
   ════════════════════════════════════════════════════════════════ */
export default function SafetyPage() {
  const rows = getArchetypes();

  const flagged = rows
    .filter(
      (a) =>
        a.funnel.overshootParticipantRate >= GUARDRAIL.overshootParticipantRate,
    )
    .sort(
      (a, b) =>
        b.funnel.overshootParticipantRate - a.funnel.overshootParticipantRate,
    );

  /* Over the threshold is not the same as unresolved. An acknowledged
     archetype is still overshooting — the number doesn't move because a
     human looked at it — but generation has resumed, so counting it as
     "on hold" would be a standing false alarm, and a console that cries
     wolf gets ignored precisely when it shouldn't be. */
  const held = flagged.filter((a) => !a.override);
  const acknowledged = flagged.filter((a) => a.override);

  const tooEasy = rows.filter(
    (a) =>
      a.funnel.activationRate >= GUARDRAIL.tooEasyActivation &&
      a.funnel.completionRate >= GUARDRAIL.tooEasyCompletion,
  );

  /* Watchlist: below the threshold, so not a hold — but the ones worth
     glancing at before they become one. */
  const watch = rows
    .filter(
      (a) =>
        a.funnel.overshootParticipantRate > 0 &&
        a.funnel.overshootParticipantRate <
          GUARDRAIL.overshootParticipantRate,
    )
    .sort(
      (a, b) =>
        b.funnel.overshootParticipantRate - a.funnel.overshootParticipantRate,
    )
    .slice(0, 8);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Safety"
        lede={`Participants massively exceeding target is not a win in a health product. More than ${pct(GUARDRAIL.overshootParticipantRate)} of them clearing ${GUARDRAIL.overshootMultiple}× the target on ${GUARDRAIL.overshootDaysToFlag}+ days raises a review that outranks every other state and pauses generation until a human clears it.`}
        aside={
          <div className="text-right text-xs">
            <div className="muted">On hold</div>
            <div
              className="mono mt-0.5 text-lg"
              style={{ color: held.length ? "var(--red)" : "var(--green)" }}
            >
              {held.length}
            </div>
          </div>
        }
      />

      {held.length === 0 ? (
        <div className="panel p-6 text-sm">
          <p className="muted">
            {flagged.length === 0
              ? "No archetype is over the overexertion threshold. Generation is not paused on safety grounds anywhere."
              : "Nothing is waiting on a human. Every archetype over the threshold has been reviewed."}
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {held.map((a) => (
            <QueueCard key={a.archetypeKey} a={a} />
          ))}
        </div>
      )}

      {acknowledged.length > 0 && (
        <section>
          <h2 className="muted mb-2 text-xs font-medium tracking-wide uppercase">
            Reviewed — still over the threshold
          </h2>
          <p className="muted mb-3 max-w-2xl text-xs">
            Generation has resumed for these. The overshoot number has not
            moved and will not until the underlying challenge changes — a
            review clears the hold, not the risk.
          </p>
          <div className="space-y-3">
            {acknowledged.map((a) => (
              <QueueCard key={a.archetypeKey} a={a} />
            ))}
          </div>
        </section>
      )}

      <Section
        title="Too easy — the Goodhart guardrail"
        lede={`The generator is reweighted by these outcomes, so it will cheat if allowed: trivially easy challenges maximise activation. Anything above ${pct(GUARDRAIL.tooEasyActivation)} activation AND ${pct(GUARDRAIL.tooEasyCompletion)} completion is demoted, not celebrated.`}
      >
        {tooEasy.length === 0 ? (
          <p className="muted text-sm">
            Nothing is clearing both bars. The generator isn&apos;t currently
            buying activation with challenges that build no habit.
          </p>
        ) : (
          <ul className="space-y-2 text-xs">
            {tooEasy.map((a) => (
              <li key={a.archetypeKey} className="flex items-center gap-3">
                <span className="w-56 shrink-0">
                  {archetypeLabel(a.archetypeKey)}
                </span>
                <span className="mono muted">
                  act {pct(a.funnel.activationRate)} · comp{" "}
                  {pct(a.funnel.completionRate)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section
        title="Overshoot watchlist"
        lede={`Below the ${pct(GUARDRAIL.overshootParticipantRate)} hold threshold, so no action is forced — but these are where a hold comes from next.`}
      >
        {watch.length === 0 ? (
          <p className="muted text-sm">
            No archetype has any participants sustaining {GUARDRAIL.overshootMultiple}× the
            target.
          </p>
        ) : (
          <div className="space-y-2">
            {watch.map((a) => (
              <div
                key={a.archetypeKey}
                className="flex items-center gap-3 text-xs"
              >
                <span className="w-56 shrink-0 truncate">
                  {archetypeLabel(a.archetypeKey)}
                </span>
                <div className="relative flex-1">
                  <Bar
                    value={
                      a.funnel.overshootParticipantRate /
                      GUARDRAIL.overshootParticipantRate
                    }
                    tone="var(--amber)"
                  />
                </div>
                <span className="mono w-10 shrink-0 text-right">
                  {pct(a.funnel.overshootParticipantRate)}
                </span>
                <span className="muted mono w-14 shrink-0 text-right">
                  n={a.funnel.joins}
                </span>
              </div>
            ))}
          </div>
        )}
      </Section>
    </div>
  );
}
