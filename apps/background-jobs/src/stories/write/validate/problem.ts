import type { StoryWriteProblemKind } from "#stories/write/contract";
import type { StoryOpAt } from "#stories/write/types";
import { DateTime } from "effect";

const QUOTE_MAX_CHARS = 80;

export const quoted = (text: string) =>
  text.length > QUOTE_MAX_CHARS ? `"${text.slice(0, QUOTE_MAX_CHARS - 1)}…"` : `"${text}"`;

export const isoMinute = (at: DateTime.Utc) =>
  `${DateTime.formatIso(at).slice(0, 16).replace("T", " ")} UTC`;

interface OpProblemOptions {
  readonly kind: StoryWriteProblemKind;
  readonly at: StoryOpAt;
  readonly message: string;
}

export const opProblem = ({ kind, at, message }: OpProblemOptions) => ({
  kind,
  opIndex: at.index,
  message: `ops[${at.index}] ${at.op.kind}: ${message}`,
});

export const updateProblem = (kind: StoryWriteProblemKind, message: string) => ({
  kind,
  opIndex: null,
  message,
});
