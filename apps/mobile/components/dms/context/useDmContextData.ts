import { useQuery } from "@reintersect/database/zero/react";
import { queries } from "@reintersect/zero";
import { Array } from "effect";
import { useMemo } from "react";
import { reintersectClosedSince } from "@/components/chat/extras/relativeDays";
import { upcomingWindow } from "@/components/home/upcomingCalls";
import { useMyMemberId } from "@/lib/member";
import { contextSections, contextStatus, isContextEmpty } from "./contextRows";

export interface DmContextDataOptions {
  readonly partnerId: string;
  readonly nowMs: number;
}

export const useDmContextData = ({ partnerId, nowMs }: DmContextDataOptions) => {
  const viewerId = useMyMemberId();
  const callFloor = upcomingWindow(nowMs).nowMs;
  const sinceMs = reintersectClosedSince(nowMs);
  const [call, callDetails] = useQuery(queries.dmContext.nextCall({ partnerId, nowMs: callFloor }));
  const [promises, promisesDetails] = useQuery(
    queries.dmExtras.pairPromises({ personId: partnerId }),
  );
  const [closedPromises, closedDetails] = useQuery(
    queries.dmExtras.pairPromisesClosedByReintersect({ personId: partnerId, sinceMs }),
  );
  const [waiting, waitingDetails] = useQuery(queries.dmContext.waitingConversations({ partnerId }));
  const [decisions, decisionsDetails] = useQuery(queries.dmContext.jointDecisions({ partnerId }));
  const [agentChats, agentChatsDetails] = useQuery(
    queries.dmContext.sharedAgentChats({ partnerId }),
  );
  const [circles, circlesDetails] = useQuery(queries.dmContext.sharedCircles({ partnerId }));
  const [memories, memoriesDetails] = useQuery(
    queries.dmExtras.pairMemories({ personId: partnerId }),
  );

  const sections = useMemo(
    () =>
      contextSections(
        {
          call,
          promises: [...promises, ...closedPromises],
          waiting,
          decisions,
          agentChats,
          circles,
          memories,
        },
        { viewerId, partnerId },
      ),
    [
      call,
      promises,
      closedPromises,
      waiting,
      decisions,
      agentChats,
      circles,
      memories,
      viewerId,
      partnerId,
    ],
  );

  const lists = [
    { details: promisesDetails, rows: promises.length },
    { details: closedDetails, rows: closedPromises.length },
    { details: waitingDetails, rows: waiting.length },
    { details: decisionsDetails, rows: decisions.length },
    { details: agentChatsDetails, rows: agentChats.length },
    { details: circlesDetails, rows: circles.length },
    { details: memoriesDetails, rows: memories.length },
    { details: callDetails, rows: call === undefined ? 0 : 1 },
  ];

  return {
    sections,
    empty: isContextEmpty(sections),
    status: contextStatus(
      Array.map(lists, ({ details, rows }) => ({
        complete: details.type === "complete",
        failed: details.type === "error",
        hasRows: rows > 0,
      })),
    ),
    retry: () => {
      for (const { details } of lists) {
        if (details.type === "error") details.retry();
      }
    },
  };
};
