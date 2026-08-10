import {
  getHistoryStateSnapshot,
  type ScrollHistoryState,
  subscribeHistoryState,
  updateHistoryState,
} from "@rocicorp/zero-virtual/core";

const DEFAULT_KEY = "scrollState";

export interface HistoryScrollStateStore<TStartRow> {
  readonly current: ScrollHistoryState<TStartRow> | null;
}

export function createHistoryScrollState<TStartRow>(
  key: string = DEFAULT_KEY,
): [HistoryScrollStateStore<TStartRow>, (state: ScrollHistoryState<TStartRow> | null) => void] {
  let raw = $state.raw<unknown>(getHistoryStateSnapshot());
  $effect(() =>
    subscribeHistoryState(() => {
      raw = getHistoryStateSnapshot();
    }),
  );

  const memo: { json: string; value: ScrollHistoryState<TStartRow> | null } = {
    json: "null",
    value: null,
  };
  const scrollState = $derived.by(() => {
    const state = raw as Record<string, unknown> | null | undefined;
    const next = (state?.[key] ?? null) as ScrollHistoryState<TStartRow> | null;
    const json = JSON.stringify(next);
    if (json === memo.json) return memo.value;
    memo.json = json;
    memo.value = next;
    return next;
  });

  const setScrollState = (newState: ScrollHistoryState<TStartRow> | null) => {
    const state = getHistoryStateSnapshot();
    updateHistoryState({
      ...(state as Record<string, unknown>),
      [key]: newState && JSON.parse(JSON.stringify(newState)),
    });
  };

  return [
    {
      get current() {
        return scrollState;
      },
    },
    setScrollState,
  ];
}
