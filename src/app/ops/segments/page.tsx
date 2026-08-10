import { MECHANIC_BY_ID } from "@/domain/mechanics";
import { METRIC_META } from "@/domain/policy";
import type { MechanicId, MetricId } from "@/domain/types";
import { KILL } from "@/health/framework";
import { PageHeader, Section } from "../_components/PageHeader";
import { SegmentBars } from "../_components/charts";
import { getSegment } from "../_data";

export const dynamic = "force-dynamic";

export default function SegmentsPage() {
  const tiers = getSegment("tier");
  const metrics = getSegment("metric");
  const mechanics = getSegment("mechanic");
  const cities = getSegment("city_id");

  return (
    <div className="space-y-6">
      <PageHeader
        title="Segments"
        lede="The aggregate hides the decision. A challenge that thrives in metros and dies in smaller cities is a targeting problem, not a dead concept — which is why the kill rule refuses to fire without a per-tier split."
      />

      <div className="grid gap-4 xl:grid-cols-2">
        <Section
          title="Activation by city tier"
          lede="The split the kill rule depends on. The marker is the 40% kill line."
        >
          <SegmentBars
            threshold={KILL.activationRate}
            rows={tiers.map((s) => ({
              label: s.label,
              value: s.activationRate,
              n: s.joins,
            }))}
          />
        </Section>

        <Section
          title="Activation by city"
          lede="One level finer. Useful for spotting a single city dragging a tier down before you act on the tier."
        >
          <SegmentBars
            threshold={KILL.activationRate}
            rows={cities.map((s) => ({
              label: s.label,
              value: s.activationRate,
              n: s.joins,
            }))}
          />
        </Section>

        <Section
          title="Repeat rate by metric"
          lede="Which behaviours actually build a habit worth coming back for — the north star, cut by what we asked people to do."
        >
          <SegmentBars
            rows={metrics.map((s) => ({
              label: METRIC_META[s.key as MetricId]?.label ?? s.label,
              value: s.repeatRate,
              n: s.joins,
            }))}
          />
        </Section>

        <Section
          title="Repeat rate by mechanic"
          lede="Which borrowed mechanics earn their place in the library. Every one of these was taken from a product where it demonstrably works; this is whether it works here."
        >
          <SegmentBars
            rows={mechanics.map((s) => ({
              label: MECHANIC_BY_ID[s.key as MechanicId]?.label ?? s.label,
              value: s.repeatRate,
              n: s.joins,
            }))}
          />
        </Section>
      </div>

      <Section
        title="Completion by metric"
        lede="Read against the 35–70% band, not maximised. A metric pinned near zero means the target is out of reach; pinned high means nobody was stretched."
      >
        <SegmentBars
          rows={metrics.map((s) => ({
            label: METRIC_META[s.key as MetricId]?.label ?? s.label,
            value: s.completionRate,
            n: s.joins,
          }))}
        />
      </Section>
    </div>
  );
}
