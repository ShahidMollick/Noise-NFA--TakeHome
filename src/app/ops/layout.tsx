import { currentDay } from "@/db";
import { Glow } from "@/components/brand";
import { OpsExplainers } from "@/components/explainers/OpsExplainers";
import { ClockControl } from "./_components/ClockControl";
import { Sidebar } from "./_components/Sidebar";
import { getCounts, getFunnel, getProvenance } from "./_data";

export const dynamic = "force-dynamic";

export default function OpsLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const counts = getCounts();
  const funnel = getFunnel();
  const provenance = getProvenance();

  return (
    <>
      {/* Slate rather than blue: the console is a working surface, and
          a saturated wash behind dense tabular data fights it. */}
      <Glow tone="slate" />
      <div className="ops-shell">
      <Sidebar
        counts={{
          open: counts.open,
          safety: counts.safety,
          archetypes: counts.archetypes,
        }}
      />

      <div>
        <div className="ops-topbar">
          <div className="min-w-0">
            <div className="text-sm font-semibold tracking-tight">
              Challenge health
            </div>
            <div className="muted text-xs">
              {counts.archetypes} archetypes ·{" "}
              {funnel.joins.toLocaleString()} joins ·{" "}
              {counts.excluded} excluded from generation
            </div>
          </div>

          <div className="ml-auto flex flex-wrap items-center gap-3">
            {/* Real vs simulated, stated in the chrome rather than
                buried in a footnote. An operator reading a 2,700-join
                funnel deserves to know what it is made of. */}
            <span
              className="chip mono"
              style={{
                color:
                  provenance.realJoins > 0 ? "var(--green)" : "var(--muted)",
              }}
              title="Real participants write to the same tables the simulator does"
            >
              {provenance.realJoins > 0
                ? `${provenance.realJoins} real · ${provenance.simUsers.toLocaleString()} simulated`
                : `${provenance.simUsers.toLocaleString()} simulated`}
            </span>
            <ClockControl day={currentDay()} />
          </div>
        </div>

        <div className="ops-body">
          <OpsExplainers />
          {children}
        </div>
      </div>
      </div>
    </>
  );
}
