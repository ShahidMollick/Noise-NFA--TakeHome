"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { Rail } from "./Rail";
import { opsExplainersFor } from "./health";

/** The console has no gutters, so the same panels arrive as a strip
 *  above the numbers they explain. Sits in the layout rather than in
 *  each page: an operator asking "how is this calculated" is asking it
 *  of whatever screen they're on, and every ops screen is downstream
 *  of the same framework. */
export function OpsExplainers() {
  const path = usePathname();
  const requested = useSearchParams().get("explain");
  return (
    <Rail
      items={opsExplainersFor(path)}
      side="right"
      variant="strip"
      defaultOpenId={requested}
    />
  );
}
