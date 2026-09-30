import type { CallContext, CallContextSource } from "./types";
import { createQuery, keepPreviousData } from "@tanstack/svelte-query";
import { Array, Order } from "effect";
import { Debounced } from "runed";
import { createMemberCallApi } from "$lib/components/calls/room/callApi";
import { UNPERSISTED_QUERY_META } from "$lib/queryPersistence";
import { hasContent, keepLastRelated } from "./callContextModel";

export const CALL_CONTEXT_PRESENCE_DEBOUNCE_MS = 1500;

const CALL_CONTEXT_STALE_MS = 30_000;

const memberCallContext: CallContextSource = (callId) => createMemberCallApi({ callId }).context();

interface CallContextOptions {
  readonly callId: () => string;
  readonly memberIds: () => readonly string[];
  readonly topicsRevision: () => number | null;
  readonly enabled: () => boolean;
  readonly source?: CallContextSource;
}

class CallContextStore {
  readonly #presence;
  readonly #query;
  #status;

  constructor(options: CallContextOptions) {
    const { callId, memberIds, topicsRevision, enabled } = options;
    const presenceKey = $derived(Array.sort(memberIds(), Order.string).join(","));

    this.#presence = new Debounced(() => presenceKey, CALL_CONTEXT_PRESENCE_DEBOUNCE_MS);
    this.#query = createQuery(() => ({
      queryKey: ["callContext", callId(), this.#presence.current, topicsRevision()],
      queryFn: (): Promise<CallContext> =>
        (options.source ?? memberCallContext)(callId()).then((fresh) =>
          keepLastRelated(this.#query.data, fresh),
        ),
      enabled: enabled(),
      placeholderData: keepPreviousData,
      staleTime: CALL_CONTEXT_STALE_MS,
      refetchOnMount: "always",
      meta: UNPERSISTED_QUERY_META,
      retry: false,
    }));
    this.#status = $derived.by(() => {
      const context = this.#query.data;

      if (context !== undefined) return hasContent(context) ? "populated" : "empty";

      return this.#query.isError ? "error" : "loading";
    });
  }

  get status() {
    return this.#status;
  }

  get context() {
    return this.#query.data;
  }

  retry = () => {
    void this.#query.refetch();
  };
}

export const useCallContext = (options: CallContextOptions) => new CallContextStore(options);
