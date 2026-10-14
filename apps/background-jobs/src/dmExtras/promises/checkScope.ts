import type { ChatMessage } from "@reintersect/chat-structuring/contract";
import type { Prisma } from "@reintersect/database";
import type { ScopeWindow } from "./checkLines.ts";
import type { PromiseCheckPromptInput } from "./checkPrompt.ts";
import { PROMISE_CHECK_CONTEXT_MAX, sortByCreatedAt } from "@reintersect/chat-structuring/contract";
import { PrismaService } from "@reintersect/database";
import { Array, Effect, Option, pipe } from "effect";
import { loadPeople } from "#circleChat/load/people";
import { callLines, conversationLines, pairLines } from "./checkLines.ts";
import { timeZonesOf } from "./circleChatExtract.ts";

const CHECKED_PROMISE_SELECT = {
  id: true,
  organizationId: true,
  ownerMemberId: true,
  text: true,
  dueAt: true,
  status: true,
  source: true,
  sourceKey: true,
  dmMessageId: true,
  chatMessageId: true,
  callId: true,
  teamId: true,
  postId: true,
  pairMemberAId: true,
  pairMemberBId: true,
  createdAt: true,
  counterparts: { select: { memberId: true } },
  check: {
    select: {
      checkKey: true,
      verdict: true,
      readThroughAt: true,
      messageCount: true,
      undoneAt: true,
    },
  },
  dmMessage: { select: { createdAt: true } },
  chatMessage: { select: { createdAt: true, postId: true, internal: true } },
  call: {
    select: {
      transcriptVersion: true,
      timelineOriginMs: true,
      startedAt: true,
      createdAt: true,
      participants: { select: { id: true, memberId: true } },
    },
  },
} satisfies Prisma.MemberPromiseSelect;

export type CheckedPromiseRow = Prisma.MemberPromiseGetPayload<{
  select: typeof CHECKED_PROMISE_SELECT;
}>;

export const loadCheckedPromise = Effect.fn("dmExtras.promises.check.loadPromise")(function* (
  promiseId: string,
) {
  const db = yield* PrismaService;

  return yield* db.memberPromise.findUnique({
    where: { id: promiseId },
    select: CHECKED_PROMISE_SELECT,
  });
});

interface PairScope {
  readonly lineSource: "dm";
  readonly memberAId: string;
  readonly memberBId: string;
}

interface ConversationScope {
  readonly lineSource: "circleChat";
  readonly teamId: string;
  readonly postId: string | null;
  readonly includeInternal: boolean;
}

const scopeOf = (promise: CheckedPromiseRow): Option.Option<PairScope | ConversationScope> =>
  Option.orElse(
    Option.map(
      Option.all({
        memberAId: Option.fromNullable(promise.pairMemberAId),
        memberBId: Option.fromNullable(promise.pairMemberBId),
      }),
      (pair): PairScope => ({ lineSource: "dm", ...pair }),
    ),
    () =>
      Option.map(
        Option.fromNullable(promise.teamId),
        (teamId): ConversationScope => ({
          lineSource: "circleChat",
          teamId,
          ...Option.match(Option.fromNullable(promise.chatMessage), {
            onNone: () => ({ postId: promise.postId, includeInternal: false }),
            onSome: (line) => ({ postId: line.postId, includeInternal: line.internal }),
          }),
        }),
      ),
  );

interface LinesInOptions {
  readonly scope: PairScope | ConversationScope;
  readonly organizationId: string;
  readonly window: ScopeWindow;
}

const linesIn = ({ scope, organizationId, window }: LinesInOptions) =>
  scope.lineSource === "dm"
    ? pairLines({
        memberAId: scope.memberAId,
        memberBId: scope.memberBId,
        organizationId,
        ...window,
      })
    : conversationLines({
        teamId: scope.teamId,
        postId: scope.postId,
        includeInternal: scope.includeInternal,
        ...window,
      });

export interface PromiseCheckScope {
  readonly input: PromiseCheckPromptInput;
  readonly lineSource: "dm" | "circleChat";
  readonly postOf: Readonly<Record<string, string | null>>;
  readonly readThroughAt: Date;
}

export interface LoadPromiseCheckScopeOptions {
  readonly promise: CheckedPromiseRow;
  readonly nowMs: number;
}

export const loadPromiseCheckScope = Effect.fn("dmExtras.promises.check.scope")(function* ({
  promise,
  nowMs,
}: LoadPromiseCheckScopeOptions) {
  const db = yield* PrismaService;

  const scope = scopeOf(promise);

  if (Option.isNone(scope)) return Option.none<PromiseCheckScope>();

  const fromCall = promise.source === "call";
  const turns = yield* Effect.if(fromCall, {
    onTrue: () => callLines(promise),
    onFalse: () => Effect.succeed(Array.empty<ChatMessage>()),
  });
  const saidAt = pipe(
    Option.map(Array.last(turns), ({ createdAt }) => new Date(createdAt)),
    Option.orElse(() =>
      Option.map(Option.fromNullable(promise.dmMessage), ({ createdAt }) => createdAt),
    ),
    Option.orElse(() =>
      Option.map(Option.fromNullable(promise.chatMessage), ({ createdAt }) => createdAt),
    ),
    Option.getOrElse(() => promise.createdAt),
  );
  const lines = yield* linesIn({
    scope: scope.value,
    organizationId: promise.organizationId,
    window: { at: saidAt, upToCount: fromCall ? 0 : PROMISE_CHECK_CONTEXT_MAX + 1 },
  });
  const since = sortByCreatedAt(lines.since);
  const messages = [...turns, ...sortByCreatedAt(lines.upTo), ...since];

  if (!Array.isNonEmptyReadonlyArray(messages)) return Option.none<PromiseCheckScope>();

  const counterpartIds = Array.map(promise.counterparts, ({ memberId }) => memberId);
  const parties = [promise.ownerMemberId, ...counterpartIds];
  const people = yield* loadPeople({
    rows: lines.authors,
    ids: Array.dedupe([...parties, ...Array.map(messages, ({ authorId }) => authorId)]),
  });
  const timeZones = yield* timeZonesOf(parties);
  const revised = yield* db.memberPromiseRevision.findFirst({
    where: { promiseId: promise.id, kind: "revised" },
    select: { id: true },
  });
  const lineId = Option.firstSomeOf([
    Option.map(Array.last(turns), ({ id }) => id),
    Option.fromNullable(promise.dmMessageId),
    Option.fromNullable(promise.chatMessageId),
  ]);

  return Option.some<PromiseCheckScope>({
    input: {
      source: promise.source,
      at: new Date(nowMs).toISOString(),
      people,
      timeZones,
      promise: {
        ownerId: promise.ownerMemberId,
        counterpartIds,
        text: promise.text,
        dueAt: Option.getOrNull(
          Option.map(Option.fromNullable(promise.dueAt), (dueAt) => dueAt.toISOString()),
        ),
        saidAt: saidAt.toISOString(),
        messageId: Option.getOrNull(
          Option.filter(lineId, (id) => Array.some(messages, (message) => message.id === id)),
        ),
        changed: revised !== null,
      },
      messages,
      omitted: Math.max(0, lines.sinceCount - since.length),
    },
    lineSource: scope.value.lineSource,
    postOf: lines.postOf,
    readThroughAt: Option.match(Array.last(since), {
      onNone: () => saidAt,
      onSome: ({ createdAt }) => new Date(createdAt),
    }),
  });
});
