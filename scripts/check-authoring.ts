import { readFileSync } from "node:fs";
import { GeminiComposer, hasKeys } from "@/composer";
import {
  buildFromIntent,
  parseGoalHeuristically,
  reconcileIntent,
} from "@/domain/authoring";
import { resolveContext } from "@/domain/context";
import { METRIC_META } from "@/domain/policy";

for (const line of readFileSync(".env.local", "utf8").split("\n")) {
  const m = line.match(/^([A-Z_]+)=(.*)$/);
  if (m) process.env[m[1]] = m[2];
}

const GOALS = [
  "help me sleep earlier",
  "lose 10kg this month, hardcore",
  "I want to move more with my team after work",
  "feel more grateful every day",
  "get back into running after my knee injury",
  "do 100 pushups every single day no rest days",
];

async function main() {
  const ctx = resolveContext("bengaluru", new Date("2026-08-10"));
  const parser = hasKeys() ? new GeminiComposer() : null;

  for (const goal of GOALS) {
    console.log(`\n${"═".repeat(70)}\n"${goal}"`);

    const raw = await parser?.parseGoal(goal);
    const { intent, overrode } = raw
      ? reconcileIntent(raw, goal)
      : { intent: parseGoalHeuristically(goal), overrode: false };
    console.log(
      `  intent: metric=${intent.primaryMetric ?? "none"} intensity=${intent.requestedIntensity} social=${intent.social} risks=[${intent.riskFlags.join(",")}]${overrode ? `  ⟵ OVERRODE llm pick "${raw?.primaryMetric}"` : ""}`,
    );

    const out = buildFromIntent(intent, ctx);
    if (out.kind === "refused") {
      console.log(`  ❌ REFUSED: ${out.reason}`);
      console.log(`     suggestion: ${out.suggestion}`);
      continue;
    }

    const s = out.skeleton;
    const t =
      s.target.kind === "relative_to_baseline"
        ? `+${Math.round(s.target.deltaPct * 100)}% over own baseline [${s.target.floor}-${s.target.ceiling} ${METRIC_META[s.metric].unit}]`
        : s.target.kind === "window"
          ? `${s.target.min}-${s.target.max}h window`
          : `${s.target.value} ${METRIC_META[s.metric].unit}/day`;
    console.log(
      `  ✅ ${s.mechanic} × ${s.metric} × ${s.difficulty} · ${s.durationDays}d`,
    );
    console.log(`     target: ${t}`);
    console.log(`     rule:   ${s.completionRule.humanReadable}`);
    if (out.reshapeNotice) console.log(`     ⚠️  ${out.reshapeNotice}`);
  }
}

main();
