import type { ActivityIconName, LabelSegment, StepActivity, StepPhase } from "./types";
import { m } from "@reintersect/copy/messages";
import { Array } from "effect";

const TERMINAL_PUNCTUATION = /[.!?…]+$/u;

const THREE_OR_MORE_DOTS = /\.{3,}/gu;

const SENTENCE_START = /^\p{Lu}\p{Ll}/u;

const LAST_SPACE = / (?=\S+$)/u;

const NO_BREAK_SPACE = "\u00A0";

export const ELLIPSIS = "…";

export const textSegment = (text: string): LabelSegment => ({ text, kind: "text" });

export const subjectSegment = (text: string): LabelSegment => ({ text, kind: "subject" });

export const phraseSegment = (text: string): LabelSegment => ({ text, kind: "phrase" });

const normalizeEllipsis = (text: string) => text.replace(THREE_OR_MORE_DOTS, ELLIPSIS);

export const withoutOrphan = (text: string) => text.trimEnd().replace(LAST_SPACE, NO_BREAK_SPACE);

export const lowerFirst = (value: string) => `${value.slice(0, 1).toLowerCase()}${value.slice(1)}`;

export const sentenceCase = (text: string) => (SENTENCE_START.test(text) ? lowerFirst(text) : text);

export const settledLabel = (text: string) => {
  const trimmed = normalizeEllipsis(text.trim());

  return TERMINAL_PUNCTUATION.test(trimmed) ? trimmed : `${trimmed}.`;
};

export const ongoingLabel = (text: string) =>
  `${normalizeEllipsis(text.trim()).replace(TERMINAL_PUNCTUATION, "")}${ELLIPSIS}`;

export const activityOf = (
  icon: ActivityIconName,
  parts: readonly LabelSegment[],
): StepActivity => ({
  icon,
  label: Array.join(
    Array.map(parts, ({ text }) => text),
    "",
  ),
  parts,
});

export const plainActivity = (icon: ActivityIconName, label: string): StepActivity => ({
  icon,
  label,
});

export const DECLINED: StepActivity = plainActivity("ban", m.agents_activity_step_declined());

interface PhaseSource {
  readonly state: string;
  readonly stopped?: boolean;
}

export const phaseOf = ({ state, stopped }: PhaseSource): StepPhase => {
  if (stopped === true) return "stopped";
  if (state === "output-available") return "settled";
  if (state === "output-error") return "failed";
  if (state === "output-denied") return "declined";

  return "running";
};

export interface PhaseLabels {
  readonly running: string;
  readonly settled: string;
  readonly failed: string;
  readonly stopped: string;
}

export const phrased = (phase: StepPhase, icon: ActivityIconName, labels: PhaseLabels) => {
  if (phase === "declined") return DECLINED;
  if (phase === "running") return plainActivity(icon, ongoingLabel(labels.running));
  if (phase === "settled") return plainActivity(icon, settledLabel(labels.settled));
  if (phase === "failed") return plainActivity("alert", settledLabel(labels.failed));

  return plainActivity("ban", settledLabel(labels.stopped));
};

export interface SubjectedOptions {
  readonly phase: StepPhase;
  readonly icon: ActivityIconName;
  readonly leads: PhaseLabels;
  readonly subject: LabelSegment;
  readonly tail?: string;
}

export const subjected = ({ phase, icon, leads, subject, tail = "" }: SubjectedOptions) => {
  const sentence = (lead: string, end: string) => [
    textSegment(lead),
    subject,
    textSegment(`${tail}${end}`),
  ];

  if (phase === "declined") return DECLINED;
  if (phase === "running") return activityOf(icon, sentence(leads.running, ELLIPSIS));
  if (phase === "settled") return activityOf(icon, sentence(leads.settled, "."));
  if (phase === "failed") return activityOf("alert", sentence(leads.failed, "."));

  return activityOf("ban", sentence(leads.stopped, "."));
};
