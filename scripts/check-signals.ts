import { CITIES, resolveContext } from "@/domain/context";
import { fetchLiveSignals } from "@/domain/signals";

/* Compares the live resolver against the climatological fallback,
   city by city. Any row where they disagree is a case the hardcoded
   seasonal table would have got wrong. */

async function main() {
  const date = new Date();
  console.log(`\n${date.toDateString()}\n${"═".repeat(96)}`);
  console.log(
    `${"CITY".padEnd(12)} ${"LIVE VERDICT".padEnd(46)} ${"CLIMATOLOGY".padEnd(28)} agree`,
  );
  console.log("─".repeat(96));

  for (const city of CITIES) {
    const live = await fetchLiveSignals(city.id, date);
    const liveCtx = resolveContext(city.id, date, live);
    const fallbackCtx = resolveContext(city.id, date, null);

    const l = liveCtx.outdoorViable
      ? "outdoor OK"
      : (liveCtx.outdoorBlockedReason ?? "");
    const f = fallbackCtx.outdoorViable
      ? "outdoor OK"
      : (fallbackCtx.outdoorBlockedReason ?? "");
    const agree = liveCtx.outdoorViable === fallbackCtx.outdoorViable;

    console.log(
      `${city.name.padEnd(12)} ${l.slice(0, 45).padEnd(46)} ${f.slice(0, 27).padEnd(28)} ${agree ? "✓" : "✗ DIFFERS"}`,
    );
    console.log(`${" ".repeat(13)}${liveCtx.signalDetail.join(" · ")}`);
  }

  // Festival resolution — the part the hardcoded calendar got wrong.
  const live = await fetchLiveSignals("mumbai", date);
  console.log(`\nFESTIVAL DATES (live, real):`);
  const key = (live?.holidays ?? []).filter((h) =>
    /diwali|holi|new year/i.test(h.name),
  );
  for (const h of key.slice(0, 8)) console.log(`  ${h.date}  ${h.name}`);

  console.log(`\nCalendar event resolution around Diwali 2026 (8 Nov):`);
  for (const d of ["2026-11-01", "2026-11-08", "2026-11-12", "2026-11-25"]) {
    const t = new Date(d);
    const withLive = resolveContext("mumbai", t, live);
    const without = resolveContext("mumbai", t, null);
    console.log(
      `  ${d}  live=${withLive.calendarEvent.padEnd(15)} hardcoded=${without.calendarEvent}`,
    );
  }
}

main();
