import { readFileSync } from "node:fs";
import { isoWeek, resolveContext } from "@/domain/context";
import { buildSlate } from "@/domain/skeleton";
import { DeterministicComposer, GeminiComposer, hasKeys } from "@/composer";

// tsx does not load .env.local automatically.
for (const line of readFileSync(".env.local", "utf8").split("\n")) {
  const m = line.match(/^([A-Z_]+)=(.*)$/);
  if (m) process.env[m[1]] = m[2];
}

async function main() {
  const date = new Date("2026-07-20");
  const ctx = resolveContext("mumbai", date);
  const { skeletons } = buildSlate(ctx, isoWeek(date));

  console.log(`CONTEXT: ${ctx.summary}\n`);

  console.log("─── DETERMINISTIC (no key needed) ───");
  const det = await new DeterministicComposer().dress(skeletons, ctx);
  det.dressings.forEach((d, i) => {
    console.log(`  ${d.name}`);
    console.log(`    ${d.pitch}`);
    console.log(`    [${skeletons[i].archetypeKey}]\n`);
  });

  if (!hasKeys()) {
    console.log("no GEMINI_API_KEYS — skipping LLM path");
    return;
  }

  console.log("─── GEMINI ───");
  const t0 = Date.now();
  const gem = await new GeminiComposer().dress(skeletons, ctx);
  console.log(`  (${Date.now() - t0}ms, degraded=${gem.degraded})\n`);
  gem.dressings.forEach((d, i) => {
    console.log(`  ${d.name}`);
    console.log(`    ${d.pitch}`);
    console.log(`    [${skeletons[i].archetypeKey}]\n`);
  });

  console.log("─── INTENT PARSING ───");
  for (const goal of [
    "help me sleep earlier",
    "lose 10kg this month, hardcore",
    "I want to move more with my team after work",
    "feel more grateful every day",
  ]) {
    const intent = await new GeminiComposer().parseGoal(goal);
    console.log(`  "${goal}"`);
    console.log(`    → ${JSON.stringify(intent)}\n`);
  }

}

main();
