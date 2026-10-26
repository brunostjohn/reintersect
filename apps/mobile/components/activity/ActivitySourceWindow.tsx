import type { ActivitySourceOrigin } from "./activityDetailQueries";
import { useQuery } from "@reintersect/database/zero/react";
import { ActivityIndicator } from "react-native";
import { dmChatRows } from "@/components/chat/model/dmRows";
import { streamRows } from "@/components/chat/model/rows";
import { useMyMemberId } from "@/lib/member";
import { ActivitySourceLines } from "./ActivitySourceLines";
import { ActivitySourceSection } from "./ActivitySourceSection";
import {
  chatMessageAnchor,
  chatSourcePage,
  dmCallAnchor,
  dmSourcePage,
} from "./activityDetailQueries";
import { sourceLinesOfRows } from "./activitySourceRows";

export interface ActivitySourceWindowProps {
  readonly origin: ActivitySourceOrigin | null;
  readonly teamSlug: string | null;
  readonly label: string;
}

type DmCallOrigin = Extract<ActivitySourceOrigin, { kind: "dmCall" }>;

type ChatOrigin = Extract<ActivitySourceOrigin, { kind: "circleChat" }>;

interface SettledDetails {
  readonly type: string;
}

const isSettled = ({ type }: SettledDetails) => type === "complete" || type === "error";

const useDmCallLines = (dm: DmCallOrigin | null, viewerId: string) => {
  const [anchor, details] = useQuery(dm !== null && dmCallAnchor(dm.personId, dm.callId));
  const cursor = anchor === undefined ? null : { id: anchor.id, createdAt: anchor.createdAt };
  const [before] = useQuery(
    dm !== null && cursor !== null && dmSourcePage(dm.personId, "backward", cursor),
  );
  const [after] = useQuery(
    dm !== null && cursor !== null && dmSourcePage(dm.personId, "forward", cursor),
  );
  const lines =
    anchor === undefined
      ? []
      : sourceLinesOfRows(dmChatRows([...(before ?? []), anchor, ...(after ?? [])], { viewerId }));

  return { lines, settled: isSettled(details) };
};

interface ChatLinesOptions {
  readonly chat: ChatOrigin | null;
  readonly viewerId: string;
  readonly teamSlug: string;
}

const useChatLines = ({ chat, viewerId, teamSlug }: ChatLinesOptions) => {
  const [anchor, details] = useQuery(
    chat !== null && chatMessageAnchor(chat.teamId, chat.messageId),
  );
  const [before] = useQuery(
    chat !== null && anchor !== undefined && chatSourcePage(chat.teamId, "backward", anchor.id),
  );
  const [after] = useQuery(
    chat !== null && anchor !== undefined && chatSourcePage(chat.teamId, "forward", anchor.id),
  );
  const lines =
    anchor === undefined
      ? []
      : sourceLinesOfRows(
          streamRows([...[...(before ?? [])].reverse(), anchor, ...(after ?? [])], {
            viewerId,
            teamSlug,
          }),
        );

  return { lines, settled: isSettled(details) };
};

export const ActivitySourceWindow = ({ origin, teamSlug, label }: ActivitySourceWindowProps) => {
  const viewerId = useMyMemberId();
  const dm = origin?.kind === "dmCall" ? origin : null;
  const chat = origin?.kind === "circleChat" ? origin : null;
  const dmLines = useDmCallLines(dm, viewerId);
  const chatLines = useChatLines({ chat, viewerId, teamSlug: teamSlug ?? "" });
  const { lines, settled } = dm === null ? chatLines : dmLines;

  if (origin === null || (lines.length === 0 && settled)) return null;

  return (
    <ActivitySourceSection label={label} note={null}>
      {lines.length === 0 ? (
        <ActivityIndicator testID="activitySourceLoading" />
      ) : (
        <ActivitySourceLines lines={lines} highlightId={dm?.callId ?? chat?.messageId ?? null} />
      )}
    </ActivitySourceSection>
  );
};
