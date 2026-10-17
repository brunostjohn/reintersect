import type { ResultType, TTL } from "@reintersect/database/zero";
import type { ChatView, UseChatWindowOptions } from "./types";
import { useZero } from "@reintersect/database/zero/react";
import { useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { ChatWindowStore } from "./chatWindowStore";

export const CHAT_QUERY_TTL: TTL = "1m";

interface MaterializedView<TView> {
  addListener(listener: (data: TView, resultType: ResultType) => void): () => void;
  destroy(): void;
}

export const toChatView = <TData, TView>(view: MaterializedView<TView>): ChatView<TData> => ({
  addListener: (listener) =>
    view.addListener((data: unknown, resultType) => listener(data as TData, resultType)),
  destroy: () => view.destroy(),
});

export const useChatWindow = <TRow, TCursor>(options: UseChatWindowOptions<TRow, TCursor>) => {
  const zero = useZero();
  const latest = useRef(options);

  const createStore = () =>
    new ChatWindowStore<TRow, TCursor>({
      config: options,
      source: {
        page: (args) => {
          const view = zero.materialize(latest.current.pageQuery(args), {
            ttl: latest.current.ttl ?? CHAT_QUERY_TTL,
          });
          zero.flushQueryChanges();

          return toChatView(view);
        },
        single: (key) => {
          const view = zero.materialize(latest.current.singleQuery(key), {
            ttl: latest.current.ttl ?? CHAT_QUERY_TTL,
          });
          zero.flushQueryChanges();

          return toChatView(view);
        },
      },
    });

  const [held, setHeld] = useState(() => ({ scope: options.scope, store: createStore() }));
  if (held.scope !== options.scope) setHeld({ scope: options.scope, store: createStore() });

  const { store } = held;
  const enabled = options.enabled ?? true;

  useLayoutEffect(() => {
    latest.current = options;
    store.configure(options);
  });

  useLayoutEffect(() => {
    if (!enabled) return;

    store.start();
    return () => store.stop();
  }, [store, enabled]);

  const snapshot = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);

  return {
    ...snapshot,
    scrollToKey: store.scrollToKey,
    jumpToLatest: store.jumpToLatest,
    retry: store.retry,
    controller: store.controller,
  };
};
