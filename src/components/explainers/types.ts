/* ════════════════════════════════════════════════════════════════
   THE EXPLAINER LAYER

   A running prototype shows you WHAT it decided and almost never WHY.
   The interesting claim in this system is not the card on screen, it
   is the shape of the pipeline behind it: a deterministic policy layer
   that composes a complete challenge, and a model that is handed the
   finished object and allowed to write two strings.

   That claim is invisible from the app. These panels make it visible
   next to the screen it applies to, so the mechanism can be checked
   against its output rather than taken on trust from a README.

   The diagrams are colour-coded BY ACTOR, and that is the whole point
   of them: on the generation flow exactly one box is violet. If the
   architecture ever drifts — if a model starts choosing metrics or
   numbers — these diagrams stop being able to tell the story, which
   is a useful thing for a diagram to be unable to do.
   ════════════════════════════════════════════════════════════════ */

/** Who does this step. Rendered as colour, and legended. */
export type Actor =
  /** A public, topical input. No user data, ever — the brief's rule. */
  | "signal"
  /** Deterministic code in the policy layer. */
  | "code"
  /** The language model. Deliberately rare. */
  | "llm"
  /** Something the person did or said. */
  | "user"
  /** A hard gate — refuses or clamps, never negotiates. */
  | "gate"
  /** Stored or derived measurement. */
  | "data";

export type FlowStep = {
  actor: Actor;
  label: string;
  note?: string;
  /** The arithmetic, where there is any. Rendered monospace and
   *  verbatim: a threshold described in prose ("we kill it when
   *  activation is low") is not a policy, it's a mood. */
  formula?: string;
};

/** A worked example, so a threshold can be checked rather than
 *  believed. Every row is a real number the console can produce, and
 *  the verdict is what the decision policy actually returns for it. */
export type WorkedExample = {
  title: string;
  rows: { label: string; value: string; verdict?: "pass" | "fail" }[];
  outcome: string;
  outcomeTone: "good" | "bad" | "neutral";
};

/** The "i" button types. Each is a different question a reader has, and
 *  they are deliberately not one generic info button — "why is my goal
 *  this number" and "what stops this hurting me" are asked by different
 *  people at different moments. */
export type ExplainerKind =
  | "generate"
  | "personalise"
  | "safety"
  | "measure"
  | "kill";

export type ExplainerItem = {
  id: string;
  kind: ExplainerKind;
  /** Collapsed button label. Short — it sits in a narrow gutter. */
  title: string;
  headline: string;
  blurb: string;
  flow: FlowStep[];
  examples?: WorkedExample[];
  footnote?: string;
  /** Which side of the phone it sits on. Ignored by the strip layout
   *  the operator console uses. */
  side: "left" | "right";
};

export const KIND_META: Record<
  ExplainerKind,
  { glyph: string; tone: string; label: string }
> = {
  generate: { glyph: "◇", tone: "var(--sky)", label: "How it was made" },
  personalise: { glyph: "◎", tone: "var(--purple)", label: "Your number" },
  safety: { glyph: "⚠", tone: "var(--gold)", label: "What can't happen" },
  measure: { glyph: "▦", tone: "var(--green)", label: "How it's judged" },
  kill: { glyph: "✕", tone: "var(--red)", label: "When it dies" },
};

export const ACTOR_META: Record<Actor, { label: string; tone: string }> = {
  signal: { label: "public signal", tone: "var(--sky)" },
  code: { label: "policy layer", tone: "var(--muted)" },
  llm: { label: "the model", tone: "var(--purple)" },
  user: { label: "the person", tone: "var(--green)" },
  gate: { label: "hard gate", tone: "var(--gold)" },
  data: { label: "measurement", tone: "var(--orange)" },
};
