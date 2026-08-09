import { archetypeHealth, generatorWeights } from "@/health/compute";

const pct = (n: number) => `${(n * 100).toFixed(0)}%`.padStart(4);
const ICON = {
  promote: "🟢",
  keep: "⚪",
  tune: "🟡",
  retire: "🔴",
  review: "⚠️ ",
} as const;

const rows = archetypeHealth().filter((a) => a.funnel.joins > 0);

console.log(
  `\n${"ARCHETYPE".padEnd(34)} ${"n".padStart(4)} ${"act".padStart(4)} ${"mid".padStart(4)} ${"comp".padStart(4)} ${"rpt".padStart(4)} score  state`,
);
console.log("─".repeat(88));
for (const a of rows) {
  const f = a.funnel;
  console.log(
    `${a.archetypeKey.padEnd(34)} ${String(f.joins).padStart(4)} ${pct(f.activationRate)} ${pct(f.midpointSurvival)} ${pct(f.completionRate)} ${pct(f.repeatRate)} ${a.verdict.score.toFixed(2)}   ${ICON[a.verdict.state]} ${a.verdict.state}`,
  );
}

console.log("\n\nDECISION QUEUE (what an operator acts on this week)\n");
const queue = rows.filter((a) =>
  ["retire", "review", "tune", "promote"].includes(a.verdict.state),
);
for (const a of queue.slice(0, 8)) {
  console.log(`${ICON[a.verdict.state]} ${a.archetypeKey}`);
  console.log(`   why:    ${a.verdict.reason}`);
  console.log(`   action: ${a.verdict.action}`);
  const tiers = Object.entries(a.byTier)
    .map(([t, v]) => `${t} ${pct(v.activationRate).trim()} (n=${v.joins})`)
    .join("  ·  ");
  console.log(`   tiers:  ${tiers}\n`);
}

const { weights, retired } = generatorWeights();
console.log(`\nCLOSED LOOP → generator weights`);
console.log(`  retired archetypes: ${retired.size ? [...retired].join(", ") : "none"}`);
const sorted = Object.entries(weights).sort((a, b) => b[1] - a[1]);
console.log(`  most promoted: ${sorted.slice(0, 3).map(([k, v]) => `${k} (${v.toFixed(2)})`).join(", ")}`);
console.log(`  most demoted:  ${sorted.slice(-3).map(([k, v]) => `${k} (${v.toFixed(2)})`).join(", ")}`);
