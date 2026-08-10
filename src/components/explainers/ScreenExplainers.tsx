"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { Rail } from "./Rail";
import { explainersFor } from "./content";

/** Route-aware, so the panel beside a screen is about that screen.
 *  Reads the pathname rather than being passed down, because the
 *  device frame is a layout concern and shouldn't have to know which
 *  page it happens to be wrapping.
 *
 *  `?explain=<id>` opens one on load, so an explanation is a thing you
 *  can send someone rather than a thing you have to talk them into
 *  finding. */
export function ScreenExplainers({ side }: { side: "left" | "right" }) {
  const path = usePathname();
  const requested = useSearchParams().get("explain");
  const items = explainersFor(path).filter((i) => i.side === side);
  return <Rail items={items} side={side} defaultOpenId={requested} />;
}
