import type { ConversationCard } from "@/components/chat/model/cardTypes";
import type { ConversationPhase } from "@/components/chat/model/types";
import type { NativeMenuItem } from "@/components/native/types";
import type { NativeIconName } from "@/lib/nativeIcons.generated";
import type { ConversationTarget, MessageCorrectionTarget } from "./correctionOptions";
import { m } from "@reintersect/copy/messages";
import { Array, Option } from "effect";
import { NATIVE_ICONS } from "@/lib/nativeIcons.generated";

const PHASE_ICON_NAMES: Record<ConversationPhase, string> = {
  discussing: "message-circle",
  waiting: "hourglass",
  agreed: "handshake",
  decided: "gavel",
  doing: "contrast",
  done: "circle-check",
  quiet: "circle-dashed",
};

const isNativeIconName = (name: string): name is NativeIconName => name in NATIVE_ICONS;

interface StatusIconSource {
  readonly phase: ConversationPhase;
  readonly icon: string | null;
}

export const statusNativeIcon = ({ phase, icon }: StatusIconSource) =>
  Option.getOrUndefined(
    Array.findFirst([icon, PHASE_ICON_NAMES[phase]], (name) =>
      name === null ? Option.none() : Option.liftPredicate(name, isNativeIconName),
    ),
  );

export interface MessageCorrectionItemsInput {
  readonly target: MessageCorrectionTarget;
  readonly onStart: () => void;
  readonly onMoveTo: (from: ConversationTarget | null) => void;
  readonly onUnfile: (from: ConversationTarget) => void;
  readonly onSplit: (from: ConversationTarget) => void;
}

export const messageCorrectionItems = ({
  target,
  onStart,
  onMoveTo,
  onUnfile,
  onSplit,
}: MessageCorrectionItemsInput): ReadonlyArray<NativeMenuItem> => {
  const moveTo: NativeMenuItem = {
    label: m.circle_chat_machine_move_to(),
    icon: "arrow-right-left",
    onPress: () => onMoveTo(target.kind === "filed" ? target.conversation : null),
  };

  if (target.kind === "unfiled") {
    return [
      { label: m.circle_chat_machine_start(), icon: "message-square-plus", onPress: onStart },
      moveTo,
    ];
  }

  const from = target.conversation;

  return [
    moveTo,
    { label: m.circle_chat_machine_unfile(), icon: "circle-minus", onPress: () => onUnfile(from) },
    { label: m.circle_chat_machine_split(), icon: "split", onPress: () => onSplit(from) },
  ];
};

export type ConversationMenuCard = Pick<ConversationCard, "postId" | "kind" | "status" | "title">;

export interface ConversationCorrectionItemsInput {
  readonly card: ConversationMenuCard;
  readonly writable: boolean;
  readonly onRename: () => void;
  readonly onMerge: () => void;
  readonly onSetStatus: () => void;
}

export const canMergeConversation = ({ kind }: Pick<ConversationCard, "kind">) =>
  kind !== "decision" && kind !== "call";

export const conversationCorrectionItems = ({
  card,
  writable,
  onRename,
  onMerge,
  onSetStatus,
}: ConversationCorrectionItemsInput): ReadonlyArray<NativeMenuItem> => {
  if (!writable) return [];

  const merge: ReadonlyArray<NativeMenuItem> = canMergeConversation(card)
    ? [{ label: m.circle_chat_machine_merge_into(), icon: "merge", onPress: onMerge }]
    : [];

  return [
    { label: m.common_actions_rename(), icon: "pencil", onPress: onRename },
    ...merge,
    {
      label: m.circle_chat_machine_set_status(),
      icon: statusNativeIcon(card.status),
      onPress: onSetStatus,
    },
  ];
};
