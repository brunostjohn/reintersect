import type { LoopStripKind } from "@/components/chat/model/cardTypes";
import type { ConversationPhase } from "@/components/chat/model/types";
import { decodeUlidTime, isUlid } from "@reintersect/database/ulid";
import { Array, Option, pipe } from "effect";
import { useSyncExternalStore } from "react";

export const LOOP_STRIP_PHASES: Record<LoopStripKind, ConversationPhase> = {
  waitingOnYou: "waiting",
  agreed: "agreed",
  new: "discussing",
  done: "done",
};

const hiddenCircles = new Set<string>();
const listeners = new Set<() => void>();

export const loopStripSince = (chatReadEntryId: string | null | undefined) =>
  pipe(Option.fromNullable(chatReadEntryId), Option.filter(isUlid), Option.map(decodeUlidTime));

export const focusesExactly = (
  focused: ReadonlyArray<string>,
  conversationIds: ReadonlyArray<string>,
) => {
  const wanted = new Set(conversationIds);

  return (
    wanted.size > 0 &&
    focused.length === wanted.size &&
    Array.every(focused, (conversationId) => wanted.has(conversationId))
  );
};

const subscribe = (listener: () => void) => {
  listeners.add(listener);

  return () => {
    listeners.delete(listener);
  };
};

export const hideLoopStrip = (teamId: string) => {
  hiddenCircles.add(teamId);
  for (const listener of listeners) listener();
};

export const useLoopStripHidden = (teamId: string) =>
  useSyncExternalStore(subscribe, () => hiddenCircles.has(teamId));
