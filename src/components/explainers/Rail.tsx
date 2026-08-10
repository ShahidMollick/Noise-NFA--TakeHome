"use client";

import { useState } from "react";
import {
  ACTOR_META,
  KIND_META,
  type ExplainerItem,
  type FlowStep,
  type WorkedExample,
} from "./types";

/* ════════════════════════════════════════════════════════════════
   THE RAIL

   Sits in the empty room either side of the handset — space that was
   doing nothing but centring the phone.

   Collapsed by default and one at a time. An explainer that is open
   by default stops being an explanation and becomes chrome: the
   reader is looking at the app, and the panel only earns attention at
   the moment they wonder how something happened. Opening one closes
   the other, because two open panels either side of a phone is a
   documentation site with a phone stuck in the middle of it.
   ════════════════════════════════════════════════════════════════ */

function Node({ step, last }: { step: FlowStep; last: boolean }) {
  const meta = ACTOR_META[step.actor];
  const emphasised = step.actor === "llm" || step.actor === "gate";

  return (
    <li className="relative pl-5">
      {/* The spine. Stops at the last node rather than dangling. */}
      {!last && (
        <span
          aria-hidden
          className="absolute top-4 bottom-0 left-[5px] w-px"
          style={{ background: "var(--line-strong)" }}
        />
      )}
      <span
        aria-hidden
        className="absolute top-[6px] left-0 h-[11px] w-[11px] rounded-full"
        style={{
          background: emphasised ? meta.tone : "var(--bg)",
          border: `1.5px solid ${meta.tone}`,
          boxShadow: emphasised ? `0 0 9px ${meta.tone}` : undefined,
        }}
      />
      <div className="pb-4">
        <div
          className="text-[11px] tracking-wide uppercase"
          style={{ color: meta.tone, opacity: emphasised ? 1 : 0.75 }}
        >
          {meta.label}
        </div>
        <div
          className="mt-0.5 text-[13px] leading-snug"
          style={{ fontWeight: emphasised ? 600 : 500 }}
        >
          {step.label}
        </div>
        {step.formula && (
          <pre
            className="mono mt-1.5 overflow-x-auto rounded-lg px-2.5 py-2 text-[11px] leading-relaxed"
            style={{
              background: "rgba(255,255,255,.04)",
              border: "1px solid var(--line)",
              color: "var(--text)",
            }}
          >
            {step.formula}
          </pre>
        )}
        {step.note && (
          <p className="muted mt-1 text-[11.5px] leading-relaxed">
            {step.note}
          </p>
        )}
      </div>
    </li>
  );
}

/* A threshold nobody has watched fire is a threshold nobody trusts.
   Each row is a real number the console produces, and the outcome is
   what the decision policy actually returns for that funnel — so a
   reader can check the rule against an instance of it rather than
   taking the prose on faith. */
function Example({ ex }: { ex: WorkedExample }) {
  const tone =
    ex.outcomeTone === "good"
      ? "var(--green)"
      : ex.outcomeTone === "bad"
        ? "var(--red)"
        : "var(--muted)";
  return (
    <div className="inset mt-2 p-3">
      <div className="text-[11px] font-medium">{ex.title}</div>
      <dl className="mt-2 space-y-1">
        {ex.rows.map((r) => (
          <div key={r.label} className="flex items-baseline justify-between gap-3">
            <dt className="muted text-[11px]">{r.label}</dt>
            <dd className="mono flex items-center gap-1.5 text-[11px]">
              {r.value}
              {r.verdict && (
                <span
                  style={{
                    color:
                      r.verdict === "pass" ? "var(--green)" : "var(--red)",
                  }}
                >
                  {r.verdict === "pass" ? "✓" : "✕"}
                </span>
              )}
            </dd>
          </div>
        ))}
      </dl>
      <p
        className="mt-2 border-t pt-2 text-[11px] leading-relaxed"
        style={{ borderColor: "var(--line)", color: tone }}
      >
        {ex.outcome}
      </p>
    </div>
  );
}

function Panel({ item, onClose }: { item: ExplainerItem; onClose: () => void }) {
  const kind = KIND_META[item.kind];
  const actorsUsed = Array.from(new Set(item.flow.map((s) => s.actor)));

  return (
    <div className="rail-panel panel p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div
            className="text-[11px] font-medium tracking-wide uppercase"
            style={{ color: kind.tone }}
          >
            {kind.glyph} {kind.label}
          </div>
          <h3 className="mt-1 text-sm font-semibold tracking-tight">
            {item.headline}
          </h3>
        </div>
        <button
          onClick={onClose}
          aria-label="Close"
          className="faint shrink-0 rounded-lg px-2 py-1 text-xs transition-colors hover:text-[var(--text)]"
        >
          ✕
        </button>
      </div>

      <p className="muted mt-2 text-xs leading-relaxed">{item.blurb}</p>

      <ol className="mt-4">
        {item.flow.map((s, i) => (
          <Node
            key={`${s.label}-${i}`}
            step={s}
            last={i === item.flow.length - 1}
          />
        ))}
      </ol>

      {item.examples && item.examples.length > 0 && (
        <div
          className="mt-1 border-t pt-3"
          style={{ borderColor: "var(--line)" }}
        >
          <div className="muted text-[10.5px] tracking-wide uppercase">
            Worked through
          </div>
          {item.examples.map((ex) => (
            <Example key={ex.title} ex={ex} />
          ))}
        </div>
      )}

      {item.footnote && (
        <p
          className="muted mt-3 border-t pt-3 text-[11.5px] leading-relaxed"
          style={{ borderColor: "var(--line)" }}
        >
          {item.footnote}
        </p>
      )}

      {/* The legend is the argument. One violet box on a generation
          flow is the whole architectural claim, and it only reads as a
          claim if the reader knows what violet means. */}
      <div
        className="mt-3 flex flex-wrap gap-x-3 gap-y-1 border-t pt-3 text-[10.5px]"
        style={{ borderColor: "var(--line)" }}
      >
        {actorsUsed.map((a) => (
          <span key={a} className="flex items-center gap-1.5">
            <span
              className="h-[7px] w-[7px] rounded-full"
              style={{ background: ACTOR_META[a].tone }}
            />
            <span className="muted">{ACTOR_META[a].label}</span>
          </span>
        ))}
      </div>
    </div>
  );
}

function Button({
  item,
  open,
  onToggle,
}: {
  item: ExplainerItem;
  open: boolean;
  onToggle: () => void;
}) {
  const kind = KIND_META[item.kind];
  return (
    <button
      onClick={onToggle}
      aria-expanded={open}
      className="rail-button"
      style={{
        borderColor: open ? kind.tone : "var(--line)",
        background: open ? "rgba(255,255,255,.05)" : undefined,
      }}
    >
      <span
        aria-hidden
        className="rail-glyph"
        style={{
          color: kind.tone,
          borderColor: open ? kind.tone : "var(--line-strong)",
        }}
      >
        i
      </span>
      <span className="text-left">
        <span
          className="block text-[10px] tracking-wide uppercase"
          style={{ color: kind.tone }}
        >
          {kind.glyph} {kind.label}
        </span>
        <span className="block text-[12px] leading-tight">{item.title}</span>
      </span>
    </button>
  );
}

export function Rail({
  items,
  side,
  defaultOpenId = null,
  variant = "rail",
}: {
  items: ExplainerItem[];
  side: "left" | "right";
  defaultOpenId?: string | null;
  /** "rail" is the phone gutter. "strip" is the operator console,
   *  which has no gutters — a row of buttons that opens a panel
   *  beneath, above the numbers the panel is explaining. */
  variant?: "rail" | "strip";
}) {
  const [openId, setOpenId] = useState<string | null>(defaultOpenId);
  if (items.length === 0) return null;
  const open = items.find((i) => i.id === openId) ?? null;

  if (variant === "strip") {
    return (
      <aside className="explainer-strip" aria-label="How this works">
        <div className="flex flex-wrap gap-2">
          {items.map((item) => (
            <Button
              key={item.id}
              item={item}
              open={open?.id === item.id}
              onToggle={() =>
                setOpenId(open?.id === item.id ? null : item.id)
              }
            />
          ))}
        </div>
        {open && (
          <div className="mt-3 max-w-3xl">
            <Panel item={open} onClose={() => setOpenId(null)} />
          </div>
        )}
      </aside>
    );
  }

  return (
    <aside className={`rail rail-${side}`} aria-label="How this works">
      {open ? (
        <Panel item={open} onClose={() => setOpenId(null)} />
      ) : (
        items.map((item) => (
          <Button
            key={item.id}
            item={item}
            open={false}
            onToggle={() => setOpenId(item.id)}
          />
        ))
      )}
    </aside>
  );
}
