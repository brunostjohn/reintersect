import type { JSONContent } from "@tiptap/core";
import type { LayoutChangeEvent } from "react-native";
import type { CallCardEntry } from "@/components/calls/callsBlockMenu";
import type { CallRsvpResponse } from "@/components/calls/types";
import type { PostCallsInputs } from "@/components/calls/usePostCalls";
import { m } from "@reintersect/copy/messages";
import { useQuery } from "@reintersect/database/zero/react";
import { plainTextFromContent } from "@reintersect/tiptap/isomorphic";
import { queries } from "@reintersect/zero";
import { useRouter } from "expo-router";
import { Phone } from "lucide-react-native";
import { useRef, useState } from "react";
import { View } from "react-native";
import { CallCard } from "@/components/calls/CallCard";
import { isLiveState, isUpcomingState } from "@/components/calls/CallCardRow";
import { CallRevealHighlight } from "@/components/calls/CallRevealHighlight";
import { ConnectedCallCard } from "@/components/calls/ConnectedCallCard";
import { retryCallProcessing } from "@/components/calls/callApi";
import { callDisplayTitle } from "@/components/calls/callFormat";
import { mirrorDetached } from "@/components/calls/callMirrorConnection";
import {
  type CallsBlockCard,
  callsBlockCards,
  isLiveCard,
} from "@/components/calls/callsBlockCards";
import { cardMenu, readOnlyMenu } from "@/components/calls/callsBlockMenu";
import { joinCall } from "@/components/calls/joinCall";
import { usePostCalls } from "@/components/calls/usePostCalls";
import { useCircleConnectionState } from "@/components/connect/circleConnectionContext";
import { PostSectionHeader } from "@/components/posts/PostSectionHeader";

const OPEN_UP_TO = 3;

export interface CallsBlockProps extends PostCallsInputs {
  revealCallId?: string;
  onRevealOffset?: (offsetY: number) => void;
}

export const CallsBlock = ({ revealCallId, onRevealOffset, ...location }: CallsBlockProps) => {
  const router = useRouter();
  const connection = useCircleConnectionState();
  const { writable } = connection;
  const calls = usePostCalls(location);
  const [reference] = useQuery(queries.posts.reference({ postId: location.postId }));
  const conversationTitle =
    plainTextFromContent(reference?.title as JSONContent | undefined).trim() ||
    m.common_labels_untitled_conversation();
  const [expanded, setExpanded] = useState<boolean | null>(null);
  const [joining, setJoining] = useState(false);
  const revealOffsets = useRef<{ block?: number; list?: number; card?: number }>({});
  const cards = callsBlockCards({ calls: calls.calls, mirrors: calls.mirrors, nowMs: calls.nowMs });
  const live = cards.some(isLiveCard);
  const revealing = cards.some(({ id }) => id === revealCallId);
  const open = expanded ?? (live || revealing || cards.length <= OPEN_UP_TO);

  if (cards.length === 0) return null;

  const reportRevealOffset = (part: "block" | "list" | "card") => (event: LayoutChangeEvent) => {
    revealOffsets.current[part] = event.nativeEvent.layout.y;
    const { block, list, card } = revealOffsets.current;
    if (block === undefined || list === undefined || card === undefined) return;
    onRevealOffset?.(block + list + card);
  };

  const join = (callId: string) => {
    if (joining) return;
    setJoining(true);
    void joinCall({
      callId,
      postId: location.postId,
      source: "calls_block",
      teamSlug: location.teamSlug,
    }).finally(() => setJoining(false));
  };

  const openSummary = (callId: string) => () =>
    router.push({ pathname: "/call/[callId]/summary", params: { callId, source: "card" } });

  const openCard = ({ call, state }: CallCardEntry) => {
    if (isUpcomingState(state) || isLiveState(state)) {
      return writable ? () => join(call.id) : undefined;
    }
    if (state === "ended_recap_deleted") return undefined;

    return openSummary(call.id);
  };

  const cardActions = (entry: CallCardEntry, title: string) => {
    const menu = cardMenu({ calls, entry, title, location, router });

    if (!writable) return { menu: readOnlyMenu(menu), onOpen: openCard(entry) };

    return {
      menu,
      onOpen: openCard(entry),
      onJoin: () => join(entry.call.id),
      onRetry: () => void retryCallProcessing(entry.call.id),
      onRsvp: (response: CallRsvpResponse) => calls.rsvp(entry.call.id, response),
    };
  };

  const detached = (originPeerId: string) =>
    connection.complete && mirrorDetached({ originPeerId, connection: connection.identity });

  const renderCard = (card: CallsBlockCard) => {
    if (card.kind === "mirror") {
      return (
        <ConnectedCallCard
          mirror={card.mirror}
          title={callDisplayTitle(
            card.mirror.title,
            m.calls_recap_call_title_fallback({ noun: "meeting" }),
          )}
          state={card.state}
          nowMs={calls.nowMs}
          detached={detached(card.mirror.originPeerId)}
          joinPending={joining}
          onJoin={writable ? () => join(card.id) : undefined}
          onOpenSummary={openSummary(card.id)}
        />
      );
    }

    const title = callDisplayTitle(card.call.title, conversationTitle);

    return (
      <CallCard
        call={card.call}
        title={title}
        state={card.state}
        nowMs={calls.nowMs}
        memberId={calls.memberId}
        joinPending={joining}
        {...cardActions(card, title)}
      />
    );
  };

  return (
    <View
      testID="callsBlock"
      className="-mt-2 px-4"
      onLayout={revealing ? reportRevealOffset("block") : undefined}
    >
      <PostSectionHeader
        testID="callsBlockToggle"
        icon={Phone}
        title={
          cards.length > 1
            ? m.calls_recap_block_heading_count({ count: cards.length })
            : m.calls_recap_block_heading()
        }
        indicator={live && !open}
        indicatorLabel={m.calls_recap_card_live()}
        open={open}
        onToggle={() => setExpanded(!open)}
      />
      {open ? (
        <View
          className="gap-1.5 pt-1"
          onLayout={revealing ? reportRevealOffset("list") : undefined}
        >
          {cards.map((card) => (
            <View
              key={card.id}
              onLayout={card.id === revealCallId ? reportRevealOffset("card") : undefined}
            >
              {renderCard(card)}
              {card.id === revealCallId ? <CallRevealHighlight /> : null}
            </View>
          ))}
        </View>
      ) : null}
    </View>
  );
};
