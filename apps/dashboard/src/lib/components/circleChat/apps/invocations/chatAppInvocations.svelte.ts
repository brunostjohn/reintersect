import type { AppInvocationScope } from "./openAppInvocations.svelte";
import type { AppInvocationRow } from "./types";
import { isLiveAppInvocation, queries } from "@reintersect/zero";
import { Array, Option, Order } from "effect";
import { untrack } from "svelte";
import { useZeroQuery } from "$lib/components/zero";
import { AnswerHolds } from "./answerHolds";
import { invocationNoticeOf } from "./invocationPresentation";

const byCreatedAt = Order.mapInput(Order.number, ({ createdAt }: AppInvocationRow) => createdAt);

const hasResult = ({ resultCommentId, resultMessageId }: AppInvocationRow) =>
  resultCommentId != null || resultMessageId != null;

const isLive = ({ expiresAt }: AppInvocationRow) =>
  isLiveAppInvocation({ expiresAt: expiresAt ?? null }, Date.now());

const belongsTo = (row: AppInvocationRow, scope: AppInvocationScope) =>
  "teamId" in scope
    ? row.teamId === scope.teamId
    : row.partnerMemberId === scope.partnerMemberId ||
      row.invokerMemberId === scope.partnerMemberId;

export const useChatAppInvocations = (scope: () => AppInvocationScope | undefined) => {
  const own = useZeroQuery(() => {
    const current = scope();

    return current === undefined ? undefined : queries.appInvocations.open(current);
  });
  const shared = useZeroQuery(() => {
    const current = scope();

    return current === undefined ? undefined : queries.appInvocations.publicPending(current);
  });
  const holds = new AnswerHolds();

  const ownRows: ReadonlyArray<AppInvocationRow> = $derived(
    Array.filter(own.current ?? [], isLive),
  );
  const sharedRows: ReadonlyArray<AppInvocationRow> = $derived(
    Array.filter(shared.current ?? [], isLive),
  );
  const live = $derived.by(() => {
    const ownIds = new Set(Array.map(ownRows, ({ id }) => id));

    return [
      ...Array.filter(ownRows, (row) => !hasResult(row)),
      ...Array.filter(sharedRows, (row) => !(ownIds.has(row.id) || hasResult(row))),
    ];
  });
  const answeredWithNotice = $derived(
    Array.filter(ownRows, (row) => hasResult(row) && Option.isSome(invocationNoticeOf(row.notice))),
  );
  const atEnd = $derived.by(() => {
    const current = scope();
    const held = Array.filter(
      holds.missingFrom(live),
      (row) => current !== undefined && belongsTo(row, current),
    );

    return Array.sort([...live, ...held], byCreatedAt);
  });

  $effect(() => {
    const rows = live;

    untrack(() => holds.settle(rows));
  });

  $effect(() => () => holds.clear());

  return {
    get atEnd() {
      return atEnd;
    },
    forResult: (messageId: string) =>
      Array.filter(
        answeredWithNotice,
        ({ resultCommentId, resultMessageId }) =>
          resultCommentId === messageId || resultMessageId === messageId,
      ),
  };
};

export type ChatAppInvocations = ReturnType<typeof useChatAppInvocations>;
