import { useZero } from "@reintersect/database/zero/react";
import { mutators } from "@reintersect/zero";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { AppState } from "react-native";
import { runMutation } from "@/lib/runMutation";
import { createMarkReadScheduler } from "./markReadScheduler";

interface CircleChatReadOptions {
  readonly teamId: string;
  readonly readEntryId: string | null;
  readonly isAtEnd: () => boolean;
}

export const useCircleChatRead = ({ teamId, readEntryId, isAtEnd }: CircleChatReadOptions) => {
  const zero = useZero();
  const latest = useRef({ readEntryId, isAtEnd });

  useLayoutEffect(() => {
    latest.current = { readEntryId, isAtEnd };
  });

  const [scheduler] = useState(() =>
    createMarkReadScheduler({
      now: Date.now,
      appActive: () => AppState.currentState === "active",
      atEnd: () => latest.current.isAtEnd(),
      readEntryId: () => latest.current.readEntryId,
      mark: (entryId) =>
        runMutation(zero.mutate(mutators.circleChat.markRead({ teamId, entryId })), {
          silent: true,
        }),
    }),
  );

  useEffect(() => {
    const subscription = AppState.addEventListener("change", (next) => {
      if (next === "active") scheduler.wake();
    });

    return () => {
      subscription.remove();
      scheduler.flush();
    };
  }, [scheduler]);

  return scheduler.reached;
};
