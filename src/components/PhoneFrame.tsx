/* ════════════════════════════════════════════════════════════════
   DEVICE FRAME

   The participant app is a phone product. On a phone it should be the
   whole screen; on a desktop browser, a 400px column floating in a
   1440px void reads as a broken website rather than as an app.

   So above 900px it renders inside a handset: bezel, status bar, side
   buttons, and — the part that actually matters — its OWN scroll
   container and its own bottom-pinned tab bar, so the page behaves
   like a phone screen instead of a narrow web page.

   Below 900px the frame is inert. No wrapper, no bezel, no fake status
   bar sitting under the real one; the document scrolls normally. That
   is why the markup is unconditional and the media query does all the
   work — a JS breakpoint would flash the wrong layout on first paint.
   ════════════════════════════════════════════════════════════════ */

import { ScreenExplainers } from "./explainers/ScreenExplainers";

function StatusBar() {
  return (
    <div className="device-status" aria-hidden>
      <span className="device-time">9:41</span>
      <span className="device-icons">
        {/* Signal */}
        <svg width="17" height="11" viewBox="0 0 17 11" fill="currentColor">
          <rect x="0" y="7.5" width="3" height="3.5" rx="1" opacity=".95" />
          <rect x="4.5" y="5.5" width="3" height="5.5" rx="1" opacity=".95" />
          <rect x="9" y="3" width="3" height="8" rx="1" opacity=".95" />
          <rect x="13.5" y="0" width="3" height="11" rx="1" opacity=".4" />
        </svg>
        {/* Wi-Fi */}
        <svg width="16" height="11" viewBox="0 0 16 12" fill="none">
          <path
            d="M1 4.2a10.5 10.5 0 0 1 14 0"
            stroke="currentColor"
            strokeWidth="1.7"
            strokeLinecap="round"
          />
          <path
            d="M3.6 7a6.8 6.8 0 0 1 8.8 0"
            stroke="currentColor"
            strokeWidth="1.7"
            strokeLinecap="round"
          />
          <path
            d="M6.2 9.7a3 3 0 0 1 3.6 0"
            stroke="currentColor"
            strokeWidth="1.7"
            strokeLinecap="round"
          />
        </svg>
        {/* Battery */}
        <svg width="25" height="12" viewBox="0 0 25 12" fill="none">
          <rect
            x="0.6"
            y="0.6"
            width="21"
            height="10.8"
            rx="3"
            stroke="currentColor"
            strokeOpacity=".45"
            strokeWidth="1"
          />
          <rect x="2.2" y="2.2" width="17" height="7.6" rx="1.8" fill="currentColor" />
          <path
            d="M23 4.2v3.6a2 2 0 0 0 0-3.6Z"
            fill="currentColor"
            fillOpacity=".45"
          />
        </svg>
      </span>
    </div>
  );
}

/* The stage is the room, the device is the phone in it, and the rails
   are the two columns of empty space either side that were previously
   doing nothing but centring. Below the breakpoint the stage collapses
   to a column and the rails fall underneath the app, because a phone
   has no gutters to put anything in. */
export function PhoneFrame({ children }: { children: React.ReactNode }) {
  return (
    <div className="device-stage">
      <ScreenExplainers side="left" />
      <div className="device">
        <div className="device-screen">
          <StatusBar />
          <div className="device-scroll">{children}</div>
        </div>
      </div>
      <ScreenExplainers side="right" />
    </div>
  );
}
