import { PageHeader } from "../_components/PageHeader";
import { QueueCard } from "../_components/QueueCard";
import { getCounts, getQueue } from "../_data";

export const dynamic = "force-dynamic";

export default function DecisionsPage() {
  const queue = getQueue();
  const counts = getCounts();
  const open = queue.filter((a) => !a.override);
  const settled = queue.filter((a) => a.override);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Decisions"
        lede="Acting here changes what the generator produces next week. A human decision beats the automatic rule in both directions — you can retire something the data hasn't condemned, or keep something the kill rule wants gone because the fix is targeting rather than deletion."
        aside={
          <div className="text-right text-xs">
            <div className="muted">Excluded from generation</div>
            <div className="mono mt-0.5 text-lg">{counts.excluded}</div>
          </div>
        }
      />

      {open.length === 0 ? (
        <div className="panel p-6 text-sm">
          <p className="muted">
            Nothing waiting. Every archetype with enough data is either
            behaving or already ruled on.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {open.map((a) => (
            <QueueCard key={a.archetypeKey} a={a} />
          ))}
        </div>
      )}

      {settled.length > 0 && (
        <section>
          <h2 className="muted mb-3 text-xs font-medium tracking-wide uppercase">
            Already ruled on
          </h2>
          <p className="muted mb-3 max-w-2xl text-xs">
            Overrides stay on the board rather than vanishing once taken. An
            operator decision that disappears is one nobody can question later,
            and these are exactly the calls the data did not justify on its own.
          </p>
          <div className="space-y-3">
            {settled.map((a) => (
              <QueueCard key={a.archetypeKey} a={a} />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
