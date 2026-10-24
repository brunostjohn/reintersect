import type { ConversationPhase } from "@reintersect/effect/schema";
import type {
  CircleStatusOption,
  ResolveStatusOptions,
  StatusChoice,
  StatusRefusalReason,
} from "./types.ts";
import { DEFAULT_STATUS_SET } from "@reintersect/chat-structuring/status";
import { LOOP_PHASES } from "@reintersect/effect/schema";
import { Array, Either, Option, pipe } from "effect";
import { promptContextValue } from "#ai/prompts/index";

export const phaseLabel = (phase: ConversationPhase) =>
  pipe(
    Array.findFirst(DEFAULT_STATUS_SET.statuses, (status) => status.phase === phase),
    Option.match({ onNone: () => phase, onSome: ({ label }) => label }),
  );

interface StatusChoicesOptions {
  readonly statuses: ReadonlyArray<CircleStatusOption>;
  readonly hasDecision: boolean;
}

export const statusChoices = ({ statuses, hasDecision }: StatusChoicesOptions) =>
  pipe(
    LOOP_PHASES,
    Array.filter((phase) => phase !== "decided" || hasDecision),
    Array.flatMap(
      (phase): ReadonlyArray<StatusChoice> => [
        { status: phase, phase, circleStatusId: null, label: phaseLabel(phase) },
        ...Array.filterMap(statuses, (status) =>
          Option.liftPredicate(
            { status: status.id, phase, circleStatusId: status.id, label: status.label },
            () => status.phase === phase,
          ),
        ),
      ],
    ),
  );

const matches = (requested: string) => (choice: StatusChoice) =>
  choice.circleStatusId === null
    ? choice.status === requested.trim().toLowerCase()
    : choice.status === requested.trim();

export const resolveStatus = ({ requested, statuses, hasDecision }: ResolveStatusOptions) =>
  pipe(
    Array.findFirst(statusChoices({ statuses, hasDecision: true }), matches(requested)),
    Either.fromOption((): StatusRefusalReason => "unknown"),
    Either.filterOrLeft(
      (choice) => choice.phase !== "decided" || hasDecision,
      (): StatusRefusalReason => "needsDecision",
    ),
  );

const choiceLine = ({ status, label, circleStatusId, phase }: StatusChoice) =>
  circleStatusId === null
    ? `${status} (${label})`
    : `${status} (${promptContextValue(label)}, a kind of ${phaseLabel(phase)})`;

export const statusChoicesText = (options: StatusChoicesOptions) =>
  Array.map(statusChoices(options), choiceLine).join(", ");
