import type { TaskOutputHandle } from "./taskOutputFeed";
import type { TaskOutputChunk, TaskOutputTarget } from "./types";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { outputStreamKey } from "./activityRows";
import { openTaskOutput } from "./taskOutputFeed";

interface TaskOutputState {
  readonly chunks: ReadonlyArray<TaskOutputChunk>;
  readonly loaded: boolean;
  readonly missing: boolean;
  readonly failed: boolean;
}

const INITIAL: TaskOutputState = { chunks: [], loaded: false, missing: false, failed: false };

export const useTaskOutput = (target: TaskOutputTarget, live: boolean) => {
  const [state, setState] = useState(INITIAL);
  const handle = useRef<TaskOutputHandle | null>(null);
  const liveRef = useRef(live);
  const key = outputStreamKey(target);

  useLayoutEffect(() => {
    liveRef.current = live;
  });

  // biome-ignore lint/correctness/useExhaustiveDependencies: the stream key identifies the target
  useEffect(() => {
    setState(INITIAL);

    const opened = openTaskOutput(target, {
      onChunks: (chunks) =>
        setState((current) => ({ ...current, chunks: [...current.chunks, ...chunks] })),
      onRead: () => setState((current) => ({ ...current, loaded: true })),
      onMissing: () => setState((current) => ({ ...current, missing: true })),
      onFailed: () => setState((current) => ({ ...current, failed: true })),
    });

    handle.current = opened;
    opened.follow(liveRef.current);

    return () => {
      opened.stop();
      handle.current = null;
    };
  }, [key]);

  useEffect(() => {
    handle.current?.follow(live);
  }, [live]);

  return {
    ...state,
    retry: () => {
      setState((current) => ({ ...current, failed: false }));
      handle.current?.follow(liveRef.current);
    },
  };
};
