import Image from "next/image";

/* ── The mark ────────────────────────────────────────────────────
   The chrome "n" roundel, on the dark plate it was drawn for. Kept as
   the supplied asset rather than redrawn as an SVG: a brand mark that
   is 95% right is worse than one that is exactly right. */
export function Logo({
  size = 28,
  className = "",
}: {
  size?: number;
  className?: string;
}) {
  return (
    <Image
      src="/nfa-logo.png"
      alt="NFA"
      width={size}
      height={size}
      priority
      className={`shrink-0 rounded-[26%] ${className}`}
      style={{ width: size, height: size }}
    />
  );
}

export function Wordmark({ sub }: { sub?: string }) {
  return (
    <span className="flex items-center gap-2.5">
      <Logo size={26} />
      <span className="text-sm font-semibold tracking-tight">
        NFA{sub && <span className="muted ml-1.5 font-normal">{sub}</span>}
      </span>
    </span>
  );
}

/* ── Ambient light ───────────────────────────────────────────────
   One hue per screen, bleeding down from the top. The page ground
   itself stays neutral near-black everywhere — colour arrives as
   light falling on it, never as a painted background. */
export type Tone = "blue" | "gold" | "green" | "violet" | "slate";

export function Glow({ tone = "blue" }: { tone?: Tone }) {
  return <div className={`glow glow-${tone}`} aria-hidden />;
}

/* ── Ring ────────────────────────────────────────────────────────
   Thick stroke, round caps, a dark inset disc behind it, and the arc
   glowing in its own colour.

   Capped at 100% deliberately: this is a health product, and a ring
   that keeps filling past the goal is an invitation to overshoot —
   which the operator side treats as a safety signal, so the
   participant side must not be quietly encouraging it. */
export function Ring({
  pct,
  size = 76,
  stroke = 7,
  label,
  sublabel,
  tone = "var(--sky)",
  glow = true,
}: {
  pct: number;
  size?: number;
  stroke?: number;
  label: string;
  sublabel?: string;
  tone?: string;
  glow?: boolean;
}) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const filled = Math.max(0, Math.min(1, pct));

  return (
    <div
      className="relative shrink-0"
      style={{ width: size, height: size }}
      role="img"
      aria-label={`${label}${sublabel ? ` ${sublabel}` : ""}`}
    >
      {/* The inset disc the arc sits on. */}
      <div
        className="absolute rounded-full"
        style={{
          inset: stroke / 2,
          background:
            "radial-gradient(circle at 50% 32%, #0e1524 0%, #070a11 78%)",
          boxShadow: "inset 0 2px 10px rgba(0,0,0,.85)",
        }}
      />
      <svg width={size} height={size} className="-rotate-90 relative">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke="var(--ring-track)"
          strokeWidth={stroke}
        />
        {/* Nothing logged yet means nothing drawn. A round cap on a
            zero-length arc still paints a dot, which reads as progress
            that hasn't happened. */}
        {filled > 0 && (
          <circle
            cx={size / 2}
            cy={size / 2}
            r={r}
            fill="none"
            stroke={tone}
            strokeWidth={stroke}
            strokeLinecap="round"
            strokeDasharray={`${c * filled} ${c}`}
            style={
              glow ? { filter: `drop-shadow(0 0 6px ${tone})` } : undefined
            }
          />
        )}
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="num text-[0.95rem] leading-none font-semibold">
          {label}
        </span>
        {sublabel && (
          <span className="muted mt-1 text-[9px] leading-none">{sublabel}</span>
        )}
      </div>
    </div>
  );
}

/* ── Glyphs ──────────────────────────────────────────────────────
   Monochrome, drawn in the same brushed-silver the product uses for
   every non-semantic icon. Colour emoji were the obvious shortcut and
   the wrong one: they drag in a second, unrelated palette and read as
   someone else's artwork sitting inside the brand.

   Colour is reserved for meaning here — gold for a streak, green for a
   day that counted, red for a kill line. */
const SILVER = "url(#nfa-silver)";

export function GlyphDefs() {
  return (
    <svg width="0" height="0" aria-hidden className="absolute">
      <defs>
        <linearGradient id="nfa-silver" x1="0" y1="0" x2="0.4" y2="1">
          <stop offset="0%" stopColor="#f4f7fb" />
          <stop offset="55%" stopColor="#c3cbd8" />
          <stop offset="100%" stopColor="#8d95a4" />
        </linearGradient>
      </defs>
    </svg>
  );
}

export function GlyphRun({ size = 22 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill={SILVER}
      aria-hidden
    >
      <circle cx="14.5" cy="4" r="2.1" />
      <path d="M12.6 7.3 9 9.1a2 2 0 0 0-1.1 1.5l-.5 3a1.1 1.1 0 0 0 2.2.36l.42-2.5 1.9-.95.02 3.35-2.6 4.6a1.15 1.15 0 0 0 2 1.14l2.6-4.5 2.5 2.1.9 3.1a1.12 1.12 0 0 0 2.15-.62l-1-3.5a2 2 0 0 0-.63-1l-2.4-2.05.05-3.9 1.55 1.9a2 2 0 0 0 1.2.7l1.9.3a1.1 1.1 0 0 0 .35-2.17l-1.6-.26-2.35-2.9a2.4 2.4 0 0 0-2.5-.8Z" />
    </svg>
  );
}

export function GlyphChart({ size = 22 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden>
      <path
        d="M3.5 20h17"
        stroke={SILVER}
        strokeWidth="1.8"
        strokeLinecap="round"
        fill="none"
      />
      <path
        d="M5 15.5 10 10l3.4 3.2L20 5.5"
        stroke={SILVER}
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        fill="none"
      />
      <path
        d="M16.4 5.5H20V9"
        stroke={SILVER}
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        fill="none"
      />
    </svg>
  );
}

/* The flame, as a streak carries it throughout the product. */
export function Flame({ size = 16 }: { size?: number }) {
  return (
    <span
      aria-hidden
      style={{
        fontSize: size,
        lineHeight: 1,
        filter: "drop-shadow(0 0 8px rgba(251,191,36,.55))",
      }}
    >
      🔥
    </span>
  );
}
