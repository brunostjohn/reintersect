import type { CircleStatusIcon, ConversationPhase } from "@reintersect/effect/schema";
import type { CircleChatStatusRow } from "@reintersect/zero";
import { LOOP_PHASES } from "@reintersect/effect/schema";
import { CONVERSATION_TITLE_MAX_LENGTH } from "@reintersect/zero/mutations";
import { Array, Data, Option, Order, String } from "effect";

export const PROPOSAL_EXAMPLES_SHOWN = 3;

export type CircleStatusSource = Pick<
  CircleChatStatusRow,
  "id" | "phase" | "label" | "icon" | "state" | "examplePostIds" | "position"
>;

export interface NewCircleStatus {
  readonly phase: ConversationPhase;
  readonly label: string;
  readonly icon: CircleStatusIcon | null;
}

interface LabelEdit {
  readonly draft: string;
  readonly current: string;
}

interface NewStatusDraft {
  readonly draft: string;
  readonly takenLabels: ReadonlyArray<string>;
}

export type NewStatusCheck = Data.TaggedEnum<{
  Empty: Record<never, never>;
  Taken: { readonly label: string };
  Ready: { readonly label: string };
}>;

export const NewStatusCheck = Data.taggedEnum<NewStatusCheck>();

const byPosition = Order.mapInput(Order.number, (status: CircleStatusSource) => status.position);

export const circleStatusSet = (rows: ReadonlyArray<CircleStatusSource>) => {
  const ordered = Array.sort(rows, byPosition);
  const active = Array.filter(ordered, ({ state }) => state === "active");

  return {
    proposals: Array.filter(ordered, ({ state }) => state === "proposed"),
    groups: Array.map(LOOP_PHASES, (phase) => ({
      phase,
      statuses: Array.filter(active, (status) => status.phase === phase),
    })),
    customCount: active.length,
  };
};

export type CircleStatusSet = ReturnType<typeof circleStatusSet>;

export const proposalExamples = (status: CircleStatusSource) =>
  Array.take(Array.dedupe(status.examplePostIds), PROPOSAL_EXAMPLES_SHOWN);

export const proposalEvidenceCount = (status: CircleStatusSource) =>
  Array.dedupe(status.examplePostIds).length;

export const committedLabel = ({ draft, current }: LabelEdit) =>
  Option.liftPredicate(
    String.trim(draft).slice(0, CONVERSATION_TITLE_MAX_LENGTH),
    (label) => String.isNonEmpty(label) && label !== current,
  );

const sameLabel = (left: string, right: string) =>
  String.toLowerCase(left) === String.toLowerCase(right);

export const activeLabels = (set: CircleStatusSet) =>
  Array.flatMap(set.groups, ({ statuses }) => Array.map(statuses, ({ label }) => label));

export const checkNewStatus = ({ draft, takenLabels }: NewStatusDraft) => {
  const label = String.trim(draft);

  if (String.isEmpty(label)) return NewStatusCheck.Empty();
  if (Array.some(takenLabels, (taken) => sameLabel(taken, label))) {
    return NewStatusCheck.Taken({ label });
  }

  return NewStatusCheck.Ready({ label });
};
