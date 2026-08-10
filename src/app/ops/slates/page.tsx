import Link from "next/link";
import { DeterministicComposer } from "@/composer/deterministic";
import { CITIES, cityById, isoWeek, resolveContext } from "@/domain/context";
import { MECHANIC_BY_ID } from "@/domain/mechanics";
import { METRIC_META } from "@/domain/policy";
import { dailyAskPlain } from "@/domain/progress";
import { buildSlate, type SlateTrace } from "@/domain/skeleton";
import type { Skeleton } from "@/domain/types";
import { PageHeader, Section } from "../_components/PageHeader";

export const dynamic = "force-dynamic";

/* ════════════════════════════════════════════════════════════════
   THE SLATE EXPLORER

   The generator's headline claim is that the same city on a different
   week produces a genuinely different, sensible slate. Until this
   page existed that claim was true, tested, and INVISIBLE: buildSlate
   was called from exactly one screen — a participant's own city, this
   week — so the only way to see a second slate was to run a script in
   a terminal.

   Two rules this page obeys, both of which matter more than they look:

   1. IT NEVER WRITES. /discover persists what it renders, because a
      participant looking at a challenge has to be able to join it.
      A preview does not, and if this page saved, an operator browsing
      hypothetical weeks would quietly inject challenges nobody was
      ever offered into the funnel the kill rule reads.

   2. IT USES THE OFFLINE COMPOSER. Naming is the only step that costs
      API quota, and an exploration tool that burns the free tier on
      slates nobody will ever join is a tool that breaks the app it is
      meant to explain.
   ════════════════════════════════════════════════════════════════ */

/** The brief's own starter seeds, as one click each. */
const SEEDS = [
  { label: "Mumbai · July · monsoon", city: "mumbai", date: "2026-07-15" },
  { label: "Delhi · January · cold + AQI", city: "delhi", date: "2026-01-14" },
  { label: "Post-Diwali · nationwide", city: "kolkata", date: "2026-11-10" },
  { label: "Bengaluru · office · evening", city: "bengaluru", date: "2026-06-10" },
];

function addWeeks(iso: string, n: number): string {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n * 7);
  return d.toISOString().slice(0, 10);
}

type Dressed = { skeleton: Skeleton; name: string; pitch: string };

async function slateFor(cityId: string, dateIso: string) {
  const city = cityById(cityId) ?? CITIES[0];
  const date = new Date(`${dateIso}T12:00:00Z`);
  /* Climatology, not the live feed. A live forecast makes this page
     non-reproducible — two operators comparing notes on "Mumbai, July"
     would see different slates — and it spends an HTTP quota on a
     hypothetical. The seasonal profile is what the seeds describe. */
  const ctx = resolveContext(city, date, null);
  const week = isoWeek(date);
  const { skeletons, trace } = buildSlate(ctx, week, { slateSize: 4 });
  const { dressings } = await new DeterministicComposer().dress(skeletons, ctx);
  const dressed: Dressed[] = skeletons.map((s, i) => ({
    skeleton: s,
    name: dressings[i]?.name ?? "—",
    pitch: dressings[i]?.pitch ?? "",
  }));
  return { ctx, week, dressed, trace };
}

export default async function SlatesPage({
  searchParams,
}: {
  searchParams: Promise<{ city?: string; date?: string }>;
}) {
  const sp = await searchParams;
  const cityId = sp.city ?? SEEDS[0].city;
  const dateIso = sp.date ?? SEEDS[0].date;

  const [now, next] = await Promise.all([
    slateFor(cityId, dateIso),
    slateFor(cityId, addWeeks(dateIso, 1)),
  ]);

  const thisKeys = new Set(now.dressed.map((d) => d.skeleton.archetypeKey));
  const overlap = next.dressed.filter((d) =>
    thisKeys.has(d.skeleton.archetypeKey),
  ).length;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Slate explorer"
        lede="What the generator produces for any city on any week, with the reasoning that produced it. Nothing here is saved — this is a preview, so browsing hypothetical weeks can't put challenges into the funnel the kill rule reads."
        aside={
          <div className="text-right text-xs">
            <div className="muted">Repeats next week</div>
            <div className="mono mt-0.5 text-lg">{overlap} of 4</div>
          </div>
        }
      />

      <Section
        title="Starter seeds"
        lede="The four scenarios in the brief, one click each."
      >
        <div className="flex flex-wrap gap-2">
          {SEEDS.map((s) => {
            const on = s.city === cityId && s.date === dateIso;
            return (
              <Link
                key={s.label}
                href={`/ops/slates?city=${s.city}&date=${s.date}`}
                className="chip transition-colors"
                style={{
                  background: on ? "rgba(96,165,250,.16)" : undefined,
                  borderColor: on ? "rgba(96,165,250,.55)" : undefined,
                  color: on ? "var(--sky)" : "var(--muted)",
                }}
              >
                {s.label}
              </Link>
            );
          })}
        </div>

        {/* A plain GET form: no client JS, no state, and the resulting
            URL is shareable, which is the whole point of a tool an
            operator is going to paste into a message. */}
        <form
          method="get"
          className="mt-4 flex flex-wrap items-end gap-2 border-t pt-4"
          style={{ borderColor: "var(--line)" }}
        >
          <label className="text-xs">
            <span className="muted block pb-1">City</span>
            <select
              name="city"
              defaultValue={cityId}
              className="field px-3 py-2 text-sm"
            >
              {CITIES.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.tier})
                </option>
              ))}
            </select>
          </label>
          <label className="text-xs">
            <span className="muted block pb-1">Week of</span>
            <input
              type="date"
              name="date"
              defaultValue={dateIso}
              className="field px-3 py-2 text-sm"
            />
          </label>
          <button type="submit" className="cta px-4 py-2 text-sm">
            Generate
          </button>
        </form>
      </Section>

      <Section
        title="What the generator was told"
        lede="Public, topical inputs only — no user data reaches this step."
      >
        <div className="grid gap-3 sm:grid-cols-2">
          <Flags ctx={now.ctx} week={now.week} />
          <div className="inset p-3.5 text-xs">
            <div className="muted mb-2">Signals</div>
            <ul className="space-y-1">
              {now.ctx.signalDetail.map((d) => (
                <li key={d} className="mono">
                  {d}
                </li>
              ))}
            </ul>
          </div>
        </div>
      </Section>

      <Section
        title={`This week — ${now.ctx.cityName}, week ${now.week}`}
        lede="Every field decided before any model is involved. The composer receives the finished object and returns a name and a pitch."
      >
        <div className="space-y-3">
          {now.dressed.map((d) => (
            <SlateCard key={d.skeleton.archetypeKey} d={d} />
          ))}
        </div>
      </Section>

      <Section
        title={`Next week — same city, same season, week ${next.week}`}
        lede={
          overlap === 0
            ? "No archetype repeats. This is the brief's bar for part 1, on screen rather than in a test."
            : `${overlap} of 4 repeat. Novelty exclusion drops archetypes used in recent weeks for this context, and relaxes only when that would leave too few options to fill a slate.`
        }
      >
        <div className="space-y-3">
          {next.dressed.map((d) => (
            <SlateCard
              key={d.skeleton.archetypeKey}
              d={d}
              repeated={thisKeys.has(d.skeleton.archetypeKey)}
            />
          ))}
        </div>
      </Section>

      <Section
        title="Why these and not others"
        lede="The whole selection step, auditable. A slate an operator cannot interrogate is a slate they cannot defend."
      >
        <Trace trace={now.trace} />
      </Section>
    </div>
  );
}

function Flags({
  ctx,
  week,
}: {
  ctx: Awaited<ReturnType<typeof slateFor>>["ctx"];
  week: number;
}) {
  const rows: [string, string][] = [
    ["City / tier", `${ctx.cityName} · ${ctx.tier}`],
    ["Month / ISO week", `${ctx.month} · ${week}`],
    ["Outdoor viable", ctx.outdoorViable ? "yes" : `no — ${ctx.outdoorBlockedReason}`],
    ["Mornings blocked", ctx.morningsBlocked ? "yes" : "no"],
    ["Evening window", ctx.eveningWindow ? "yes" : "no"],
    ["Calendar", ctx.calendarEvent],
    ["Source", ctx.signalSource],
  ];
  return (
    <div className="inset p-3.5 text-xs">
      <div className="muted mb-2">Derived flags</div>
      <dl className="space-y-1.5">
        {rows.map(([k, v]) => (
          <div key={k} className="flex justify-between gap-3">
            <dt className="muted">{k}</dt>
            <dd className="mono text-right">{v}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

function SlateCard({ d, repeated }: { d: Dressed; repeated?: boolean }) {
  const s = d.skeleton;
  const meta = METRIC_META[s.metric];
  return (
    <div
      className="panel p-4"
      style={repeated ? { borderColor: "rgba(251,191,36,.4)" } : undefined}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="eyebrow" style={{ color: "var(--sky)" }}>
            {meta.purpose}
          </div>
          <div className="mt-0.5 text-sm font-semibold">{d.name}</div>
          <p className="muted mt-1 text-xs">{d.pitch}</p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {repeated && (
            <span className="chip" style={{ color: "var(--gold)" }}>
              repeat
            </span>
          )}
          <span className="chip faint">{s.durationDays}d</span>
        </div>
      </div>

      <p className="muted mt-2 text-xs">
        <span className="faint">Good if </span>
        {MECHANIC_BY_ID[s.mechanic].fitLine}
      </p>

      <div
        className="mt-3 grid gap-2 border-t pt-3 text-xs sm:grid-cols-3"
        style={{ borderColor: "var(--line)" }}
      >
        <div>
          <div className="faint text-[10px]">Each day</div>
          <div className="mt-0.5">{dailyAskPlain(s)}</div>
        </div>
        <div className="sm:col-span-2">
          <div className="faint text-[10px]">To finish</div>
          <div className="mt-0.5">{s.completionRule.humanReadable}</div>
        </div>
      </div>

      <div className="mono faint mt-3 text-[10px]">{s.archetypeKey}</div>
    </div>
  );
}

function Trace({ trace }: { trace: SlateTrace }) {
  return (
    <div className="space-y-4 text-xs">
      <div className="flex flex-wrap gap-6">
        <Stat label="Candidates considered" value={trace.candidatesConsidered} />
        <Stat label="Dropped for novelty" value={trace.excludedForNovelty.length} />
        <Stat label="Dropped on health" value={trace.excludedForHealth.length} />
      </div>

      {trace.rejectedMechanics.length > 0 && (
        <div>
          <div className="muted mb-1.5">Mechanics ruled out by the context</div>
          <ul className="space-y-1">
            {trace.rejectedMechanics.map((r) => (
              <li key={r.id} className="inset px-3 py-2">
                <span className="mono">{r.id}</span>
                <span className="muted"> — {r.reason}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {trace.excludedForNovelty.length > 0 && (
        <div>
          <div className="muted mb-1.5">
            Excluded because a recent week already used them
          </div>
          <div className="mono faint flex flex-wrap gap-1.5">
            {trace.excludedForNovelty.map((k) => (
              <span key={k} className="chip faint">
                {k}
              </span>
            ))}
          </div>
        </div>
      )}

      {trace.excludedForHealth.length > 0 && (
        <div>
          <div className="muted mb-1.5">
            Excluded by the health loop — retired, or weighted to near zero
          </div>
          <div className="mono faint flex flex-wrap gap-1.5">
            {trace.excludedForHealth.map((k) => (
              <span key={k} className="chip faint">
                {k}
              </span>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div>
      <div className="muted">{label}</div>
      <div className="mono mt-0.5 text-lg">{value}</div>
    </div>
  );
}
