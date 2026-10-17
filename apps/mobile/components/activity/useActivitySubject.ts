import type { ActivityItemSource } from "./activityEntry";
import type { ActivityEntry, ActivityPersonView } from "./types";
import { useQuery } from "@reintersect/database/zero/react";
import { queries } from "@reintersect/zero";
import { Option, pipe } from "effect";
import { useMyMemberId } from "@/lib/member";
import { activityEntryNamedBySubject, activityPersonOf, isOwnPromiseItem } from "./activityEntry";
import { activityPromiseOf } from "./activityPromise";

type PromiseItem = Pick<ActivityEntry, "subjectKind" | "subjectId" | "reason">;

export const useActivityPromise = (entry: PromiseItem | undefined) => {
  const memberId = useMyMemberId();
  const promiseId = entry !== undefined && isOwnPromiseItem(entry) ? entry.subjectId : null;
  const [row, details] = useQuery(
    promiseId !== null && queries.dmExtras.promise({ id: promiseId }),
  );
  const current = row !== undefined && row.id === promiseId ? row : undefined;

  return {
    current: current === undefined ? null : activityPromiseOf(current, memberId),
    settled: current !== undefined || details.type === "complete" || details.type === "error",
    failed: details.type === "error",
    retry: () => {
      if (details.type === "error") details.retry();
    },
  };
};

export type ActivityPromiseState = ReturnType<typeof useActivityPromise>;

export const closesPromise = (entry: ActivityEntry, promise: ActivityPromiseState) =>
  isOwnPromiseItem(entry) &&
  (promise.current === null ? !promise.settled : promise.current.state === "open");

export const useNamedActivityEntry = (source: ActivityEntry | undefined) => {
  const promise = useActivityPromise(source);
  const [moveRequestRow] = useQuery(
    source?.subjectKind === "moveRequest" && queries.dmExtras.moveRequest({ id: source.subjectId }),
  );
  const moveRequest =
    moveRequestRow !== undefined && moveRequestRow.id === source?.subjectId
      ? moveRequestRow
      : undefined;

  return {
    entry:
      source === undefined
        ? undefined
        : activityEntryNamedBySubject(source, { promiseText: promise.current?.text, moveRequest }),
    promise,
  };
};

type ChatMessageItem = Pick<ActivityItemSource, "subjectKind" | "message">;

export const useChatMessageCard = (row: ChatMessageItem | undefined) => {
  const postId = row?.subjectKind === "chatMessage" ? (row.message?.postId ?? null) : null;
  const [card] = useQuery(postId !== null && queries.circleChat.relatedCard({ postId }));

  return card !== undefined && card.id === postId ? card : undefined;
};

type DmEntry = Pick<ActivityEntry, "subjectKind" | "subjectId" | "actor">;

export const useDmPartner = (entry: DmEntry | undefined): ActivityPersonView | null => {
  const actorIsPartner = entry !== undefined && entry.actor?.id === entry.subjectId;
  const [person] = useQuery(
    entry?.subjectKind === "dm" &&
      !actorIsPartner &&
      queries.people.person({ memberId: entry.subjectId }),
  );

  if (entry?.subjectKind !== "dm") return null;
  if (actorIsPartner) return entry.actor;

  return pipe(Option.fromNullable(person), Option.flatMap(activityPersonOf), Option.getOrNull);
};
