import { useQuery } from "@reintersect/database/zero/react";
import { queries } from "@reintersect/zero";
import { Duration } from "effect";
import { useNow } from "@/components/calls/useNow";
import { isMemberMessage } from "@/components/chat/model/dmRows";
import { isJoinedCircleMember } from "@/components/chat/model/followUps";
import { useMessageCorrections } from "@/components/circleChat/corrections/useMessageCorrections";
import { useCircleChatFlag } from "@/hooks/useCircleChatFlag";
import { useMyMemberId } from "@/lib/member";
import { useChatExtrasState } from "./useChatExtrasState";
import { useChatFollowUps } from "./useChatFollowUps";
import { usePromises } from "./usePromises";

const CLOCK_TICK_MS = Duration.toMillis(Duration.minutes(1));

const anyMessage = () => true;

export interface CircleChatExtrasOptions {
  readonly teamId: string;
  readonly corrections: boolean;
  readonly now?: number;
  readonly onJumpToMessage?: (messageId: string) => void;
}

export const useCircleChatExtras = ({
  teamId,
  corrections,
  now,
  onJumpToMessage,
}: CircleChatExtrasOptions) => {
  const tick = useNow(CLOCK_TICK_MS);
  const clock = now ?? tick;
  const [membership] = useQuery(queries.circleChat.membership({ teamId }));
  const messageCorrections = useMessageCorrections({ teamId, enabled: corrections });
  const followUps = useChatFollowUps({
    enabled: true,
    allowed: isJoinedCircleMember(membership),
    key: "chatMessageId",
    messageKind: "circleChat",
    teamId,
    noteToSelf: false,
    allowsMessage: anyMessage,
  });
  const promises = usePromises({ scope: { kind: "circle", teamId }, enabled: true, now: clock });

  return useChatExtrasState({
    followUps,
    promises,
    corrections: corrections ? messageCorrections : null,
    agentReactions: false,
    now: clock,
    onJumpToMessage,
  });
};

export interface DmChatExtrasOptions {
  readonly partnerId: string;
  readonly extras?: boolean;
  readonly now?: number;
  readonly onJumpToMessage?: (messageId: string) => void;
}

export const useDmChatExtras = ({
  partnerId,
  extras,
  now,
  onJumpToMessage,
}: DmChatExtrasOptions) => {
  const tick = useNow(CLOCK_TICK_MS);
  const clock = now ?? tick;
  const viewerId = useMyMemberId();
  const flag = useCircleChatFlag();
  const enabled = extras ?? flag === true;
  const followUps = useChatFollowUps({
    enabled,
    allowed: enabled,
    key: "dmMessageId",
    messageKind: "dm",
    noteToSelf: partnerId === viewerId,
    allowsMessage: isMemberMessage,
  });
  const promises = usePromises({ scope: { kind: "direct", partnerId }, enabled, now: clock });

  return useChatExtrasState({
    followUps,
    promises,
    corrections: null,
    agentReactions: true,
    now: clock,
    onJumpToMessage,
  });
};
