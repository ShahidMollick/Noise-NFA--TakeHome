import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "NFA — Challenges",
  description:
    "Weekly fitness challenges built for where you are, tracked day by day — and an operator console that measures whether any of them are actually working.",
};

/* No global navigation. The two audiences get genuinely different
   shells: the participant gets a phone-shaped app with a tab bar, the
   operator gets a wide console. A shared header would have forced both
   into whichever compromise suited neither. */
export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
