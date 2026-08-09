import Link from "next/link";
import { cookies } from "next/headers";
import { composerStatus, getComposer } from "@/composer";
import { currentDay } from "@/db";
import { getParticipant, joinedIds } from "@/db/participant";
import { recentArchetypes, saveChallengeStable, slateChallengeId } from "@/db/repo";
import { cityById, isoWeek, resolveContext } from "@/domain/context";
import { MECHANIC_BY_ID } from "@/domain/mechanics";
import { METRIC_META, declaredBaseline, validate } from "@/domain/policy";
import { dailyAskConcrete } from "@/domain/progress";
import { fetchLiveSignals } from "@/domain/signals";
import { buildSlate } from "@/domain/skeleton";
import type { Challenge } from "@/domain/types";
import { generatorWeights } from "@/health/compute";
import { Flame, Glow } from "@/components/brand";

export const dynamic = "force-dynamic";

/* ════════════════════════════════════════════════════════════════
   DISCOVER — the weekly slate, for the person who might join it.

   The operator's version of this screen showed archetype keys, the
   candidate count, novelty exclusions and composer provenance. All of
   it is real and all of it belongs on /ops. What survives here is the
   one piece of provenance a PARTICIPANT benefits from: why these
   challenges and not others, phrased as a fact about their week
   ("it's going to rain") rather than as a fact about the generator.
   ════════════════════════════════════════════════════════════════ */

function whyThisWeek(ctx: ReturnType<typeof resolveContext>): string | null {
  const bits: string[] = [];
  if (ctx.outdoorBlockedReason) bits.push(ctx.outdoorBlockedReason);
  if (ctx.calendarEvent === "post_diwali")
    bits.push("it's the week after Diwali");
  if (ctx.calendarEvent === "new_year_reset") bits.push("it's early January");
  if (ctx.calendarEvent === "exam_season") bits.push("it's exam season");
  if (bits.length === 0) return null;
  return `${bits.join(", and ")} — so this week leans indoors and gentle on timing.`;
}

/* ════════════════════════════════════════════════════════════════
   THE CARD

   Four lines, answering the three questions a reader has before they
   will join anything:

     PURPOSE     what is this for?          ← the metric, said plainly
     NAME + PITCH  what would I be doing?
     GOOD IF…    is it for me?              ← the mechanic, said plainly
     EACH DAY / TO FINISH  can I do it?     ← a real number, not a %

   The version this replaces shipped four cards whose only visible
   differences were a name and a duration. Three of them were step
   challenges, so "15% more steps than usual" appeared three times
   under three weather-themed titles, and a reader choosing between
   them had nothing to choose on. Purpose and fit are both lookups on
   fields the generator had already decided — the information existed,
   it just never reached the screen.
   ════════════════════════════════════════════════════════════════ */
function Card({
  challenge,
  joined,
  baseline,
  featured = false,
}: {
  challenge: Challenge;
  joined: boolean;
  baseline: number | null;
  featured?: boolean;
}) {
  const isStreak = challenge.completionRule.kind === "longest_streak";
  const purpose = METRIC_META[challenge.metric].purpose;
  const fit = MECHANIC_BY_ID[challenge.mechanic].fitLine;

  return (
    <Link
      href={`/c/${challenge.id}`}
      className="panel block p-5 transition-transform duration-200 hover:-translate-y-0.5"
      style={
        featured
          ? {
              borderColor: "rgba(96,165,250,.45)",
              background:
                "linear-gradient(160deg, rgba(96,165,250,.09), transparent 60%)",
            }
          : undefined
      }
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="eyebrow" style={{ color: "var(--sky)" }}>
            {purpose}
          </div>
          <h2 className="mt-1 text-base font-semibold tracking-tight">
            {challenge.name}
          </h2>
        </div>
        {joined ? (
          <span
            className="chip shrink-0"
            style={{
              borderColor: "rgba(34,197,94,.45)",
              color: "var(--green)",
            }}
          >
            Joined
          </span>
        ) : (
          <span className="chip faint shrink-0">{challenge.durationDays}d</span>
        )}
      </div>

      <p className="muted mt-1.5 text-sm">{challenge.pitch}</p>

      {/* The one line that distinguishes two cards sharing a purpose. */}
      <p className="mt-2.5 text-xs" style={{ color: "var(--muted)" }}>
        <span className="faint">Good if </span>
        {fit}
      </p>

      <div
        className="mt-4 flex items-end gap-4 border-t pt-3 text-xs"
        style={{ borderColor: "var(--line)" }}
      >
        <div>
          <div className="faint text-[10px]">Each day</div>
          <div className="mt-0.5">{dailyAskConcrete(challenge, baseline)}</div>
        </div>
        <div className="ml-auto text-right">
          <div className="faint text-[10px]">To finish</div>
          <div
            className="mt-0.5 flex items-center justify-end gap-1.5"
            style={{ color: isStreak ? "var(--gold)" : undefined }}
          >
            {isStreak && <Flame size={11} />}
            {isStreak
              ? `${challenge.completionRule.requiredStreak}-day streak`
              : `${challenge.completionRule.requiredDays} of ${challenge.durationDays} days`}
          </div>
        </div>
      </div>
    </Link>
  );
}

export default async function DiscoverPage() {
  const uid = (await cookies()).get("nfa_uid")!.value;
  const me = getParticipant(uid)!;
  const city = cityById(me.cityId)!;

  const date = new Date();
  const live = await fetchLiveSignals(city, date);
  const ctx = resolveContext(city, date, live);
  const weekSeed = isoWeek(date);

  const { weights, retired } = generatorWeights();
  const { skeletons } = buildSlate(ctx, weekSeed, {
    slateSize: 4,
    // Strictly earlier weeks — this render is about to persist THIS
    // week, and reading it back would exclude what it just showed.
    recentArchetypes: recentArchetypes(ctx.contextKey, 2, weekSeed),
    healthWeights: weights,
    retiredArchetypes: retired,
    /* Note: no personal constraints here. The slate is a SHARED
       object — everyone in this city sees the same four challenges
       this week, which is what makes archetype-level measurement mean
       anything. Personal fit is applied below, per participant. */
  });

  const composer = getComposer();
  const { dressings } = await composer.dress(skeletons, ctx);
  const status = composerStatus();

  const today = currentDay();
  const mine = joinedIds(me.id);

  const cards = skeletons.map((s, i) => {
    const id = slateChallengeId(ctx.contextKey, weekSeed, s.archetypeKey);
    const challenge: Challenge = {
      ...s,
      id,
      name: dressings[i]?.name ?? "This week's challenge",
      pitch: dressings[i]?.pitch ?? "",
      composedBy: status.active === "gemini" ? "gemini" : "deterministic",
      reshapeNotice: null,
      createdAt: new Date().toISOString(),
    };
    saveChallengeStable(challenge, {
      cityId: city.id,
      tier: city.tier,
      startDay: today,
    });

    return {
      challenge,
      joined: mine.has(id),
      fit: validate(challenge, me.constraints),
    };
  });

  const offered = cards.filter((c) => c.fit.ok);
  const filtered = cards.length - offered.length;

  const why = whyThisWeek(ctx);

  /* ── ONE RECOMMENDATION ─────────────────────────────────────────
     Four equal options is a decision; one plus three alternatives is
     a choice. The pick is the LOWEST COMMITMENT still open to them —
     shortest window, then gentlest — because the only thing a first
     challenge has to do is get finished. Nothing is hidden: the other
     three sit directly underneath, in full.

     Deliberately not "the healthiest archetype". Promoting whatever
     currently scores best would feed the generator its own output and
     make the health numbers a measure of what got promoted rather
     than of what works. */
  const DIFFICULTY_RANK = { easy: 0, moderate: 1, hard: 2 };
  const openToJoin = offered.filter((c) => !c.joined);
  const recommended =
    openToJoin.length > 1
      ? [...openToJoin].sort(
          (a, b) =>
            a.challenge.durationDays - b.challenge.durationDays ||
            DIFFICULTY_RANK[a.challenge.difficulty] -
              DIFFICULTY_RANK[b.challenge.difficulty],
        )[0]
      : null;
  const rest = offered.filter((c) => c !== recommended);

  /* The participant's own starting number, so every card can answer
     "how much?" with a figure instead of a percentage. Null if they
     skipped the question at onboarding, in which case the cards fall
     back to the percentage — honest, just less useful. */
  const baselineFor = (metric: Challenge["metric"]) =>
    declaredBaseline(metric, me.activityLevel);

  return (
    <>
      <Glow tone="blue" />
      <div className="above space-y-5">
        <header>
          <h1 className="display text-[2rem]">This week</h1>
          <p className="muted mt-1 text-sm">
            {city.name} · four new challenges, refreshed every Monday
          </p>
        </header>

        {why && (
          <div className="inset p-3.5 text-xs" style={{ color: "var(--muted)" }}>
            {why}
          </div>
        )}

        {recommended && (
          <section className="space-y-2">
            <div className="rule-label">Start here</div>
            <Card {...recommended} baseline={baselineFor(recommended.challenge.metric)} featured />
          </section>
        )}

        <section className="space-y-3">
          {recommended && rest.length > 0 && (
            <div className="rule-label">Also this week</div>
          )}
          {rest.map((c) => (
            <Card
              key={c.challenge.id}
              {...c}
              baseline={baselineFor(c.challenge.metric)}
            />
          ))}
        </section>

        {filtered > 0 && (
          <p className="faint text-xs">
            {filtered} other challenge{filtered === 1 ? "" : "s"} ran this week
            that {filtered === 1 ? "isn't" : "aren't"} a fit for what you told
            us about your health. We&apos;d rather show you fewer than set you
            something we shouldn&apos;t.
          </p>
        )}

        <Link
          href="/goal"
          className="tile block p-5 transition-transform duration-200 hover:-translate-y-0.5"
        >
          <div className="text-sm font-semibold tracking-tight">
            Something else in mind?
          </div>
          <p className="muted mt-1 text-sm">
            Describe it in your own words and we&apos;ll build you a challenge
            that works the same way as these.
          </p>
        </Link>
      </div>
    </>
  );
}
