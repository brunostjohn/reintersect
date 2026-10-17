import type { ReactNode } from "react";
import type { ChatPromise } from "@/components/chat/model/promises";
import type { ChatMessageRow } from "@/components/chat/model/types";
import type { MessageCorrections } from "@/components/circleChat/corrections/useMessageCorrections";
import type { ChatExtrasScope } from "./ChatExtrasProvider";
import type { ChatExtrasMenu } from "./chatExtrasContext";
import type { PromiseWhyRequest } from "./PromiseWhySheet";
import type { TrackedFollowUps } from "./useChatFollowUps";
import type { TrackedPromises } from "./usePromises";
import { useQuery } from "@reintersect/database/zero/react";
import { queries } from "@reintersect/zero";
import { useCallback, useMemo, useState } from "react";
import { reactionEmojiName } from "./agentReactionItems";
import { ChatMessageExtras } from "./ChatMessageExtras";
import { chatExtraMenuItems } from "./chatExtraItems";
import { useChatExtraMenuItems } from "./chatExtrasContext";
import { closedChangeOf } from "./promiseMachine";
import { useFollowUpItems } from "./useFollowUpItems";

export interface ChatExtrasStateOptions {
  readonly followUps: TrackedFollowUps;
  readonly promises: TrackedPromises;
  readonly corrections: MessageCorrections | null;
  readonly agentReactions: boolean;
  readonly now: number;
  readonly onJumpToMessage?: (messageId: string) => void;
}

export interface ChatExtrasRowData {
  readonly followUps: TrackedFollowUps["lookup"];
  readonly promises: TrackedPromises["lookup"];
  readonly now: number;
}

export interface ChatExtras extends ChatExtrasScope {
  readonly useExtraMenuItems: typeof useChatExtraMenuItems;
  readonly renderExtras: (row: ChatMessageRow) => ReactNode;
  readonly extraData: ChatExtrasRowData;
}

const IDLE_CLOCK = 0;

const noCorrections = () => [];

export const useChatExtrasState = ({
  followUps,
  promises,
  corrections,
  agentReactions,
  now,
  onJumpToMessage,
}: ChatExtrasStateOptions): ChatExtras => {
  const followUpItems = useFollowUpItems(followUps);
  const [why, setWhy] = useState<PromiseWhyRequest | null>(null);
  const [customEmoji] = useQuery(agentReactions && queries.customEmoji.workspace({}));
  const whyKey = why?.key;
  const rowNow = followUps.lookup.size + promises.lookup.size === 0 ? IDLE_CLOCK : now;
  const correctionItems = corrections?.itemsFor ?? noCorrections;
  const { remind } = followUpItems;

  const extraData = useMemo(
    (): ChatExtrasRowData => ({
      followUps: followUps.lookup,
      promises: promises.lookup,
      now: rowNow,
    }),
    [followUps.lookup, promises.lookup, rowNow],
  );

  const openWhy = useCallback((promise: ChatPromise) => {
    const change = closedChangeOf(promise.machine);

    if (change === null) return;

    setWhy((current) => ({ key: (current?.key ?? 0) + 1, promise, change }));
  }, []);

  const renderExtras = useCallback(
    (row: ChatMessageRow) => {
      const rowPromises = promises.forMessage(row.messageId);
      const followUp = followUps.forMessage(row.messageId);

      if (rowPromises.length === 0 && followUp === undefined) return null;

      return (
        <ChatMessageExtras
          promises={rowPromises}
          followUp={followUp}
          now={rowNow}
          actions={promises}
          onWhy={openWhy}
        />
      );
    },
    [followUps, promises, rowNow, openWhy],
  );

  const menu = useMemo(
    (): ChatExtrasMenu => ({
      itemsFor: ({ row, writable, removeAgent }) =>
        chatExtraMenuItems({
          row,
          writable,
          corrections: correctionItems,
          followUps,
          onRemind: remind,
          removeAgent,
          emojiName: (emoji) => reactionEmojiName(emoji, customEmoji ?? []),
        }),
    }),
    [correctionItems, followUps, remind, customEmoji],
  );

  return {
    useExtraMenuItems: useChatExtraMenuItems,
    renderExtras,
    extraData,
    menu,
    sheets: {
      followUp: followUpItems.sheet,
      why: {
        request: why,
        now,
        onJump: onJumpToMessage,
        onDismiss: () => setWhy((current) => (current?.key === whyKey ? null : current)),
      },
      picker: corrections?.picker ?? null,
    },
  };
};
