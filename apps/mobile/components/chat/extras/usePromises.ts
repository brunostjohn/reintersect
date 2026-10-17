import type { MutatorResult } from "@reintersect/database/zero";
import type {
  ChatPromise,
  ChatPromiseLookup,
  PromiseState,
} from "@/components/chat/model/promises";
import type { ChatPromises } from "@/components/chat/model/surface";
import { m } from "@reintersect/copy/messages";
import { useQuery, useZero } from "@reintersect/database/zero/react";
import { mutators, queries } from "@reintersect/zero";
import { Array } from "effect";
import { useMemo, useState } from "react";
import { useMyMemberId } from "@/lib/member";
import { observeMutation } from "@/lib/optimisticMutation";
import { showToast } from "@/lib/toast";
import { chatPromises, promisesByMessage, withClosedPromises } from "./promiseLookup";
import { reintersectClosedSince } from "./relativeDays";

export type ChatPromisesScope =
  | { readonly kind: "circle"; readonly teamId: string }
  | { readonly kind: "direct"; readonly partnerId: string };

export interface ChatPromisesOptions {
  readonly scope: ChatPromisesScope;
  readonly enabled: boolean;
  readonly now: number;
}

export interface TrackedPromises extends ChatPromises {
  readonly lookup: ChatPromiseLookup;
}

const NO_PROMISES: ReadonlyArray<ChatPromise> = [];

interface ReportOptions {
  readonly mutate: () => MutatorResult;
  readonly failure: string;
  readonly onFailure?: () => void;
}

const report = ({ mutate, failure, onFailure }: ReportOptions) =>
  void observeMutation(mutate).confirmed.then((confirmed) => {
    if (confirmed) return;

    showToast({ kind: "error", title: failure });
    onFailure?.();
  });

export const usePromises = ({ scope, enabled, now }: ChatPromisesOptions): TrackedPromises => {
  const zero = useZero();
  const viewerId = useMyMemberId();
  const sinceMs = reintersectClosedSince(now);
  const teamId = enabled && scope.kind === "circle" ? scope.teamId : null;
  const personId = enabled && scope.kind === "direct" ? scope.partnerId : null;
  const [circleOpen] = useQuery(teamId !== null && queries.dmExtras.circlePromises({ teamId }));
  const [circleClosed] = useQuery(
    teamId !== null && queries.dmExtras.circlePromisesClosedByReintersect({ teamId, sinceMs }),
  );
  const [pairOpen] = useQuery(personId !== null && queries.dmExtras.pairPromises({ personId }));
  const [pairClosed] = useQuery(
    personId !== null && queries.dmExtras.pairPromisesClosedByReintersect({ personId, sinceMs }),
  );
  const [closedHere, setClosedHere] = useState<ReadonlyArray<ChatPromise>>([]);
  const key = scope.kind === "circle" ? "chatMessageId" : "dmMessageId";

  const lookup = useMemo(() => {
    const open = promisesByMessage({ rows: circleOpen ?? pairOpen ?? [], key, viewerId });
    const datedCircleClosed = Array.filter(circleClosed ?? [], ({ dueAt }) => dueAt !== null);
    const closedElsewhere = chatPromises({
      rows: teamId === null ? (pairClosed ?? []) : datedCircleClosed,
      key,
      viewerId,
    });

    return withClosedPromises(open, [...closedHere, ...closedElsewhere]);
  }, [circleOpen, circleClosed, pairOpen, pairClosed, closedHere, key, teamId, viewerId]);

  return useMemo(() => {
    const release = (id: string) =>
      setClosedHere((current) => Array.filter(current, (promise) => promise.id !== id));

    const close = (promise: ChatPromise, state: PromiseState) =>
      setClosedHere((current) => [
        ...Array.filter(current, ({ id }) => id !== promise.id),
        { ...promise, state },
      ]);

    return {
      lookup,
      forMessage: (messageId) => lookup.get(messageId) ?? NO_PROMISES,
      markDone: (promise) => {
        close(promise, "done");
        report({
          mutate: () => zero.mutate(mutators.promise.markDone({ id: promise.id, via: "button" })),
          failure: m.dm_extras_promise_done_failed(),
          onFailure: () => release(promise.id),
        });
      },
      drop: (promise) => {
        close(promise, "dropped");
        report({
          mutate: () => zero.mutate(mutators.promise.drop({ id: promise.id })),
          failure: m.dm_extras_promise_drop_failed(),
          onFailure: () => release(promise.id),
        });
      },
      reopen: (promise) =>
        report({
          mutate: () => zero.mutate(mutators.promise.reopen({ id: promise.id })),
          failure: m.dm_extras_promise_reopen_failed(),
        }),
    };
  }, [zero, lookup]);
};
