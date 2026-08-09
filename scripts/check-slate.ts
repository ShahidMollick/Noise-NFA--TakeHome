import { isoWeek, resolveContext } from "@/domain/context";
import { buildSlate } from "@/domain/skeleton";

function show(city: string, date: Date) {
  const ctx = resolveContext(city, date);
  const wk = isoWeek(date);
  const { skeletons, trace } = buildSlate(ctx, wk);
  console.log(`\n=== ${ctx.summary} | week ${wk} ===`);
  console.log(
    `    candidates=${trace.candidatesConsidered}  rejected=${trace.rejectedMechanics.map((r) => r.id).join(",") || "none"}`,
  );
  for (const s of skeletons) {
    const t =
      s.target.kind === "relative_to_baseline"
        ? `+${Math.round(s.target.deltaPct * 100)}% over baseline [${s.target.floor}-${s.target.ceiling}]`
        : s.target.kind === "window"
          ? `${s.target.min}-${s.target.max}h window`
          : `${s.target.value}`;
    console.log(`  • ${s.archetypeKey.padEnd(36)} ${s.durationDays}d  ${t}`);
    console.log(`    ${s.completionRule.humanReadable}`);
  }
  return skeletons.map((s) => s.archetypeKey);
}

const a = show("mumbai", new Date("2026-07-13"));
const b = show("mumbai", new Date("2026-07-20"));
const c = show("mumbai", new Date("2026-07-27"));
show("delhi", new Date("2026-01-12"));
show("bengaluru", new Date("2026-11-10"));

const overlap = (x: string[], y: string[]) =>
  x.filter((k) => y.includes(k)).length;
console.log(`\n--- NOVELTY: same city, consecutive weeks, no memory ---`);
console.log(`wk28 vs wk29 overlap: ${overlap(a, b)}/${a.length}`);
console.log(`wk29 vs wk30 overlap: ${overlap(b, c)}/${b.length}`);

// With novelty memory enabled, the following week must not reuse anything.
const ctx = resolveContext("mumbai", new Date("2026-07-20"));
const withMemory = buildSlate(ctx, isoWeek(new Date("2026-07-20")), {
  recentArchetypes: new Set(a),
});
console.log(
  `wk29 with wk28 excluded: overlap ${overlap(a, withMemory.skeletons.map((s) => s.archetypeKey))}/${a.length} (expect 0)`,
);
