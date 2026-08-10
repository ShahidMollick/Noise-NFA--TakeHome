import { cache } from "react";
import {
  archetypeHealth,
  dataProvenance,
  overallFunnel,
  segmentHealth,
  weeklyTrend,
  type ArchetypeHealth,
  type SegmentDimension,
} from "@/health/compute";
import type { OperatorState } from "@/health/framework";

/* Every health figure is derived at read time from the append-only
   activity log, which is the right call for definitions that will
   change — but the console's shell and its page both need the same
   numbers, and archetypeHealth() is a query per archetype. React's
   cache() dedupes them within a single request, so navigating between
   sections costs one computation rather than two. */

export const getArchetypes = cache((): ArchetypeHealth[] =>
  archetypeHealth().filter((a) => a.funnel.joins > 0),
);

export const getFunnel = cache(() => overallFunnel());

/** A week carrying only a handful of joins is noise, and on a line
 *  chart it is noise drawn at full weight — one n=2 week dragged every
 *  series to 0% and made the legend read "Repeat 0%". Omitted weeks are
 *  reported in the UI rather than silently dropped. */
export const MIN_TREND_JOINS = 10;

export const getTrend = cache(() => {
  const all = weeklyTrend().filter((t) => t.joins > 0);
  const shown = all.filter((t) => t.joins >= MIN_TREND_JOINS);
  return { points: shown, omitted: all.length - shown.length };
});

export const getProvenance = cache(() => dataProvenance());

export const getSegment = cache((d: SegmentDimension) => segmentHealth(d));

/** Order matters and is stated once: safety outranks everything,
 *  including a good score. */
export const QUEUE_ORDER: Record<OperatorState, number> = {
  review: 0,
  retire: 1,
  tune: 2,
  promote: 3,
  keep: 4,
};

/** Anything not in a steady state, plus anything a human has already
 *  ruled on — an override is a decision that stays visible rather than
 *  disappearing off the board the moment it's taken. */
export const getQueue = cache((): ArchetypeHealth[] =>
  getArchetypes()
    .filter((a) => a.verdict.state !== "keep" || a.override)
    .sort(
      (a, b) => QUEUE_ORDER[a.verdict.state] - QUEUE_ORDER[b.verdict.state],
    ),
);

export const getCounts = cache(() => {
  const rows = getArchetypes();
  return {
    archetypes: rows.length,
    /* Only the ones still awaiting a human — an override already
       actioned shouldn't keep nagging from the sidebar. */
    open: getQueue().filter((a) => !a.override).length,
    safety: rows.filter((a) => a.verdict.state === "review" && !a.override)
      .length,
    excluded: rows.filter((a) => !a.inGeneration).length,
  };
});
