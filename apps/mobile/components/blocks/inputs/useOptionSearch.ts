import type { OptionSearchState, SearchOutcome } from "@reintersect/tiptap/isomorphic/blockUiView";
import {
  SEARCH_DEBOUNCE_MS,
  SEARCH_MAX_RESULTS,
  SEARCH_MIN_LENGTH,
} from "@reintersect/tiptap/isomorphic/blockUiView";
import { Array } from "effect";
import { useEffect, useRef, useState } from "react";

const IDLE: OptionSearchState = { status: "idle" };

export const useOptionSearch = (search: (query: string) => Promise<SearchOutcome>) => {
  const [state, setState] = useState<OptionSearchState>(IDLE);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const latest = useRef(0);
  const lastQuery = useRef("");

  useEffect(
    () => () => {
      clearTimeout(timer.current);
      latest.current += 1;
    },
    [],
  );

  const update = (query: string) => {
    const trimmed = query.trim();
    const token = latest.current + 1;

    clearTimeout(timer.current);
    latest.current = token;
    lastQuery.current = trimmed;
    if (trimmed.length < SEARCH_MIN_LENGTH) {
      setState(IDLE);
      return;
    }

    setState((current) => ({
      status: "searching",
      query: trimmed,
      options: current.status === "idle" ? [] : current.options,
    }));
    timer.current = setTimeout(() => {
      void search(trimmed).then((outcome) => {
        if (token !== latest.current) return;

        setState(
          outcome.status === "completed"
            ? {
                status: "completed",
                query: trimmed,
                options: Array.take(outcome.options, SEARCH_MAX_RESULTS),
              }
            : { status: "failed", query: trimmed, options: [] },
        );
      });
    }, SEARCH_DEBOUNCE_MS);
  };

  return { state, update, retry: () => update(lastQuery.current) };
};
