import type { DayCell, Progress } from "@/domain/progress";

const LEGEND = [
  { className: "day-hit", label: "Counted" },
  { className: "day-frozen", label: "Rest day" },
  { className: "day-missed", label: "Under the bar" },
  { className: "day-future", label: "To come" },
];

function chunk(days: DayCell[], size: number): DayCell[][] {
  const out: DayCell[][] = [];
  for (let i = 0; i < days.length; i += size) out.push(days.slice(i, i + size));
  return out;
}

/* The day-wise view, laid out as the streak calendar is: weeks of
   seven, a filled marker for a day that counted, a hollow ring for one
   that didn't, and a bar under each week showing how much of it landed.

   Note what this is NOT: a schedule of different daily prescriptions.
   Every day asks the same thing of you (unless the mechanic ramps,
   which is shown separately), and the forgiveness lives in the rule
   rather than in a per-day script. A rigid plan turns one missed
   Tuesday into "behind schedule"; a grid plus a rule turns it into a
   spare day — the difference between a habit and a deadline. */
export function DayGrid({ progress }: { progress: Progress }) {
  const weeks = chunk(progress.days, 7);

  return (
    <div>
      <div className="space-y-3">
        {weeks.map((week, wi) => {
          const hits = week.filter((d) => d.state === "hit").length;
          const settled = week.filter((d) => d.state !== "future").length;
          const isCurrent = week.some((d) => d.state === "today");

          return (
            <div key={wi}>
              <div className="grid grid-cols-7 gap-1.5">
                {week.map((d) => (
                  <div
                    key={d.dayIndex}
                    className={`day day-${d.state}${progress.isStreakRule ? " day-flame" : ""}`}
                    title={
                      d.value === null
                        ? `Day ${d.dayIndex + 1}${d.isCalibration ? " · measuring your baseline" : ""}`
                        : `Day ${d.dayIndex + 1} — ${Math.round(d.value).toLocaleString()} of ${Math.round(d.target).toLocaleString()}`
                    }
                  >
                    {d.state === "hit"
                      ? /* A streak counts days in a chain, so its
                           calendar carries the flame the rest of the
                           product uses for one. A consistency rule
                           counts days in a tally, and a tick reads
                           truer for that. */
                        progress.isStreakRule
                        ? "🔥"
                        : "✓"
                      : d.state === "frozen"
                        ? "❄"
                        : d.dayIndex + 1}
                  </div>
                ))}
                {/* Pad the final short week so the grid stays aligned. */}
                {Array.from({ length: 7 - week.length }, (_, i) => (
                  <div key={`pad-${i}`} />
                ))}
              </div>

              {settled > 0 && (
                <div
                  className="week-bar mt-1.5"
                  style={{
                    width: `${(week.length / 7) * 100}%`,
                    opacity: isCurrent ? 1 : 0.45,
                    background:
                      hits === 0
                        ? "rgba(255,255,255,.07)"
                        : `linear-gradient(90deg, rgba(251,191,36,.75) ${(hits / week.length) * 100}%, rgba(255,255,255,.07) ${(hits / week.length) * 100}%)`,
                  }}
                  title={`${hits} of ${week.length} days counted this week`}
                />
              )}
            </div>
          );
        })}
      </div>

      <div className="faint mt-4 flex flex-wrap gap-x-4 gap-y-2 text-[10px]">
        {LEGEND.map((l) => (
          <span key={l.label} className="flex items-center gap-1.5">
            <span
              className={`day ${l.className}`}
              style={{ width: 10, height: 10, aspectRatio: "auto" }}
            />
            {l.label}
          </span>
        ))}
      </div>
    </div>
  );
}
