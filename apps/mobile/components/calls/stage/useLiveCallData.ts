import type { JSONContent } from "@tiptap/core";
import { m } from "@reintersect/copy/messages";
import { useQuery } from "@reintersect/database/zero/react";
import { plainTextFromContent } from "@reintersect/tiptap/isomorphic";
import { queries } from "@reintersect/zero";
import { Array, Option, pipe } from "effect";
import { callTitle, participantName, toCallPeople } from "@/components/calls/callPeople";

export const useLiveCallData = (callId: string) => {
  const [call, details] = useQuery(queries.calls.byId({ callId }));
  const [reference] = useQuery(queries.calls.reference({ callId }));
  const participants = call?.participants ?? [];
  const conversationTitle =
    plainTextFromContent(reference?.post?.title as JSONContent | undefined).trim() ||
    m.common_labels_untitled_conversation();
  const names = new Map(
    Array.flatMap(participants, (participant) =>
      participant.memberId === null
        ? []
        : [[participant.memberId, participantName(participant)] as const],
    ),
  );
  const users = new Map(
    Array.flatMap(participants, ({ memberId, member }) =>
      memberId === null || member?.user == null ? [] : [[memberId, member.user] as const],
    ),
  );
  const present = toCallPeople(
    Array.filter(
      participants,
      (participant) => participant.present && participant.kind !== "agent",
    ),
    participants,
  );
  const offRecord =
    call === undefined || call.offRecordSince === null
      ? null
      : {
          byMemberId: pipe(
            call.offRecordPeriods,
            Array.findLast(({ endedAt }) => endedAt === null),
            Option.map(({ startedById }) => startedById),
            Option.getOrNull,
          ),
        };

  return {
    call,
    missing: details.type === "complete" && call === undefined,
    title: callTitle(call?.title ?? null, conversationTitle),
    subtitle: call?.title?.trim() ? conversationTitle : null,
    circleEmoji: reference?.team?.emoji ?? "",
    names,
    users,
    present,
    offRecord,
  };
};
