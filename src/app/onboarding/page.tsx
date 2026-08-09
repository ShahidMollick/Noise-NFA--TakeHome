import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { CITIES, cityById, nearestCuratedCity } from "@/domain/context";
import { resolveCity } from "@/domain/geo";
import { getParticipant } from "@/db/participant";
import { Glow, Logo } from "@/components/brand";
import { PhoneFrame } from "@/components/PhoneFrame";
import { OnboardingForm } from "./OnboardingForm";

export const dynamic = "force-dynamic";

export default async function OnboardingPage() {
  const uid = (await cookies()).get("nfa_uid")?.value;
  if (uid && getParticipant(uid)) redirect("/today");

  /* Coarse IP lookup so the first screen already shows the right city
     without asking for a location permission nobody wants to grant
     before they know what the app is. It is a default, not a decision —
     the list is right there. */
  const fwd = (await headers()).get("x-forwarded-for");
  const { city } = await resolveCity({ ip: fwd?.split(",")[0]?.trim() || null });
  const detected = cityById(city.id) ?? nearestCuratedCity(city.lat, city.lon);

  return (
    <PhoneFrame>
      <Glow tone="blue" />
      <main className="app-shell above pt-10">
        <Logo size={44} />
        <h1 className="display mt-6 text-[2.1rem]">
          Three questions,
          <br />
          then you&apos;re in
        </h1>
        <p className="muted mt-3 text-sm">
          No account, no email. Your city decides which weather and calendar
          the challenges are built around, a rough sense of how much you move
          lets us show you real numbers from day one, and anything to work
          around only ever makes what we set you gentler.
        </p>

        <OnboardingForm
          cities={CITIES.map((c) => ({ id: c.id, name: c.name }))}
          detectedId={detected.id}
        />
      </main>
    </PhoneFrame>
  );
}
