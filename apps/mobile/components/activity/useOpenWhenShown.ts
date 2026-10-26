import type { ActivityEntry } from "./types";
import type { ActivityActions } from "./useActivityActions";
import { useFocusEffect } from "expo-router";
import { useCallback, useEffect, useRef } from "react";

type OpenableEntry = Pick<ActivityEntry, "id" | "unread" | "deleted">;

const useLatest = <A>(value: A) => {
  const latest = useRef(value);

  useEffect(() => {
    latest.current = value;
  });

  return latest;
};

export const useOpenWhenShown = (
  entry: OpenableEntry | undefined,
  shown: boolean,
  open: ActivityActions["open"],
) => {
  const latest = useLatest({ entry, open });
  const id = entry?.id ?? null;

  useEffect(() => {
    const current = latest.current.entry;

    if (shown && id !== null && current !== undefined) latest.current.open(current);
  }, [id, shown, latest]);
};

export const useOpenWhileFocused = (
  entry: OpenableEntry | undefined,
  open: ActivityActions["open"],
) => {
  const latest = useLatest({ entry, open });
  const id = entry?.id ?? null;

  useFocusEffect(
    useCallback(() => {
      const current = latest.current.entry;

      if (id !== null && current !== undefined) latest.current.open(current);
    }, [id, latest]),
  );
};
