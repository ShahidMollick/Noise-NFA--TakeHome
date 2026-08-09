import Link from "next/link";
import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { getParticipant } from "@/db/participant";
import { Logo } from "@/components/brand";
import { PhoneFrame } from "@/components/PhoneFrame";
import { TabBar } from "./_components/TabBar";

export const dynamic = "force-dynamic";

/* Every participant screen needs an identity, so the guard lives here
   rather than being repeated (and eventually forgotten) in each page. */
export default async function AppLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const uid = (await cookies()).get("nfa_uid")?.value;
  const me = uid ? getParticipant(uid) : null;
  if (!me) redirect("/onboarding");

  /* The ambient glow is set by each PAGE rather than here, because its
     hue carries meaning — gold for a streak, blue for everything else.
     Owning it in the layout would flatten that back to decoration. */
  return (
    <PhoneFrame>
      <div className="above mx-auto flex max-w-[30rem] items-center justify-between px-5 pt-4">
        <Logo size={24} />
        <Link href="/" className="faint text-xs hover:text-[var(--text)]">
          Exit
        </Link>
      </div>

      <div className="app-shell pt-3">{children}</div>
      <TabBar />
    </PhoneFrame>
  );
}
