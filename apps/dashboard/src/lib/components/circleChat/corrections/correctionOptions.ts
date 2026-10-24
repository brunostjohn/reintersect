import type {
  CircleChatConversationRow,
  CircleChatPaneEventRow,
  CircleChatStatusRow,
} from "@reintersect/zero";
import type {
  ChatMessageRow,
  ConversationPhase,
  FilingState,
  StatusChip,
} from "$lib/components/circleChat/types";
import { LOOP_PHASES } from "@reintersect/effect/schema";
import { Array, Match, Option, Order, pipe } from "effect";
import { showsStatus } from "$lib/components/circleChat/primitives/statusLabel";
import { conversationTitle } from "$lib/components/circleChat/rowLabels";

export interface ConversationTarget {
  readonly postId: string;
  readonly title: string;
}

export type MessageCorrectionTarget =
  | { readonly kind: "filed"; readonly conversation: ConversationTarget }
  | { readonly kind: "unfiled" };

export interface PickerConversation extends ConversationTarget {
  readonly phase: ConversationPhase | null;
  readonly machineTitle: boolean;
}

export type PickerSource = Pick<
  CircleChatConversationRow,
  "id" | "titleText" | "titleSource" | "phase" | "engaged"
>;

export type StatusSource = Pick<
  CircleChatStatusRow,
  "id" | "phase" | "label" | "icon" | "state" | "position"
>;

type PaneReplyRow = NonNullable<CircleChatPaneEventRow["reply"]>;

export interface MergeEventSource extends Pick<CircleChatPaneEventRow, "kind"> {
  readonly reply?: Pick<PaneReplyRow, "id" | "repliesToId"> | undefined;
}

export interface StatusMenuOption {
  readonly key: string;
  readonly phase: ConversationPhase;
  readonly circleStatusId: string | null;
  readonly label: string | null;
  readonly icon: string | null;
}

export interface StatusMenuGroup {
  readonly phase: ConversationPhase;
  readonly options: ReadonlyArray<StatusMenuOption>;
}

interface StatusMenuOptions {
  readonly statuses: ReadonlyArray<StatusSource>;
  readonly hasDecision: boolean;
}

const byPosition = Order.mapInput(Order.number, ({ position }: StatusSource) => position);

export const filedConversationId = (filing: FilingState) =>
  Match.value(filing).pipe(
    Match.discriminator("kind")("filed", "explicit", "corrected", ({ conversationId }) =>
      Option.some(conversationId),
    ),
    Match.orElse(() => Option.none<string>()),
  );

export const messageCorrectionTarget = ({
  filing,
  conversation,
}: Pick<ChatMessageRow, "filing" | "conversation">) =>
  Option.match(filedConversationId(filing), {
    onNone: (): MessageCorrectionTarget => ({ kind: "unfiled" }),
    onSome: (postId): MessageCorrectionTarget => ({
      kind: "filed",
      conversation: {
        postId,
        title: conversationTitle(
          conversation?.conversationId === postId ? conversation.title : null,
        ),
      },
    }),
  });

export const pickerConversations = (
  rows: ReadonlyArray<PickerSource>,
  exclude: ReadonlyArray<string>,
) =>
  Array.filterMap(rows, (row) =>
    exclude.includes(row.id)
      ? Option.none()
      : Option.some<PickerConversation>({
          postId: row.id,
          title: conversationTitle(row.titleText),
          phase: showsStatus(row) ? row.phase : null,
          machineTitle: row.titleSource === "machine",
        }),
  );

const phaseOption = (phase: ConversationPhase): StatusMenuOption => ({
  key: phase,
  phase,
  circleStatusId: null,
  label: null,
  icon: null,
});

const circleStatusOption = (status: StatusSource): StatusMenuOption => ({
  key: status.id,
  phase: status.phase,
  circleStatusId: status.id,
  label: status.label,
  icon: status.icon,
});

export const statusMenuGroups = ({ statuses, hasDecision }: StatusMenuOptions) => {
  const active = pipe(
    statuses,
    Array.filter((status) => status.state === "active"),
    Array.sort(byPosition),
  );

  return Array.filterMap(LOOP_PHASES, (phase) =>
    phase === "decided" && !hasDecision
      ? Option.none()
      : Option.some<StatusMenuGroup>({
          phase,
          options: [
            phaseOption(phase),
            ...Array.filterMap(active, (status) =>
              status.phase === phase ? Option.some(circleStatusOption(status)) : Option.none(),
            ),
          ],
        }),
  );
};

export const statusMenuValue = (
  status: Pick<StatusChip, "phase" | "engaged" | "circleStatusId">,
) => (showsStatus(status) ? (status.circleStatusId ?? status.phase) : undefined);

export const mergedRootMessageIds = (events: ReadonlyArray<MergeEventSource>) =>
  Array.filterMap(events, (event) =>
    pipe(
      Option.fromNullable(event.reply),
      Option.filter((reply) => event.kind === "reply" && reply.repliesToId === null),
      Option.map(({ id }) => id),
    ),
  );
