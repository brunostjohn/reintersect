import type { ChatPromises } from "$lib/components/chatSurface/types";
import type { ChatPromise, PromiseMessageKey, PromiseSource, PromiseState } from "./promises";
import { m } from "@reintersect/copy/messages";
import { mutators } from "@reintersect/zero";
import { Array } from "effect";
import { useAuthContext } from "$lib/components/authGuard/context";
import { useZeroMutation } from "$lib/components/zero";
import { chatPromises, promisesByMessage, withClosedPromises } from "./promises";

interface ChatPromiseStoreOptions {
  readonly rows: () => ReadonlyArray<PromiseSource> | undefined;
  readonly closedByReintersect: () => ReadonlyArray<PromiseSource> | undefined;
  readonly key: PromiseMessageKey;
}

const NO_PROMISES: ReadonlyArray<ChatPromise> = [];

export const createChatPromises = ({
  rows,
  closedByReintersect,
  key,
}: ChatPromiseStoreOptions): ChatPromises => {
  const auth = useAuthContext();

  let closedHere = $state.raw<ReadonlyArray<ChatPromise>>([]);

  const open = $derived(promisesByMessage({ rows: rows() ?? [], key, viewerId: auth.memberId }));
  const closedElsewhere = $derived(
    chatPromises({ rows: closedByReintersect() ?? [], key, viewerId: auth.memberId }),
  );
  const lookup = $derived(withClosedPromises(open, [...closedHere, ...closedElsewhere]));

  const release = (id: string) => {
    closedHere = Array.filter(closedHere, (promise) => promise.id !== id);
  };

  const close = (promise: ChatPromise, state: PromiseState) => {
    closedHere = [
      ...Array.filter(closedHere, ({ id }) => id !== promise.id),
      { ...promise, state },
    ];
  };

  const done = useZeroMutation(() => ({
    mutator: mutators.promise.markDone,
    errorMessage: m.dm_extras_promise_done_failed(),
    onServerFailure: (_failure, { id }) => release(id),
  }));
  const drop = useZeroMutation(() => ({
    mutator: mutators.promise.drop,
    errorMessage: m.dm_extras_promise_drop_failed(),
    onServerFailure: (_failure, { id }) => release(id),
  }));
  const reopen = useZeroMutation(() => ({
    mutator: mutators.promise.reopen,
    errorMessage: m.dm_extras_promise_reopen_failed(),
  }));

  return {
    forMessage: (messageId) => lookup.get(messageId) ?? NO_PROMISES,
    markDone: (promise) => {
      close(promise, "done");
      void done.mutate({ id: promise.id, via: "button" });
    },
    drop: (promise) => {
      close(promise, "dropped");
      void drop.mutate({ id: promise.id });
    },
    reopen: (promise) => void reopen.mutate({ id: promise.id }),
  };
};
