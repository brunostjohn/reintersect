import type { Prisma } from "@reintersect/database";
import type { Paid } from "#middleware/index";
import { COUNTERPART_PROMISE_TAG } from "@reintersect/agent-memory";
import { keepCounterpartPromise } from "@reintersect/background-jobs";
import { AGENT_MEMORY_CURRENT_WHERE, PrismaService } from "@reintersect/database";
import { loadCallForMember, requireCircleScope } from "@reintersect/effect/calls";
import { assertCircleWritableViaPrisma } from "@reintersect/zero/server";
import { Clock, Effect, Option } from "effect";
import { CallPromiseNotFoundError } from "./errors";

interface CounterpartPromiseWhereOptions {
  readonly memoryId: string;
  readonly organizationId: string;
  readonly teamId: string;
}

export const counterpartPromiseWhere = ({
  memoryId,
  organizationId,
  teamId,
}: CounterpartPromiseWhereOptions) =>
  ({
    id: memoryId,
    organizationId,
    scopeKind: "circle",
    teamId,
    kind: "commitment",
    tag: COUNTERPART_PROMISE_TAG,
    ...AGENT_MEMORY_CURRENT_WHERE,
  }) satisfies Prisma.AgentMemoryWhereInput;

export interface MarkCallPromiseKeptOptions {
  readonly auth: Pick<Paid, "member" | "org" | "user">;
  readonly callId: string;
  readonly memoryId: string;
}

export const markCallPromiseKept = Effect.fn("calls.markPromiseKept")(function* ({
  auth,
  callId,
  memoryId,
}: MarkCallPromiseKeptOptions) {
  const db = yield* PrismaService;

  const { call } = yield* loadCallForMember({
    callId,
    memberId: auth.member.id,
    organizationId: auth.org.id,
  });

  const { teamId, postId } = yield* requireCircleScope(call);

  yield* assertCircleWritableViaPrisma(teamId);

  const promiseWhere = counterpartPromiseWhere({
    memoryId,
    organizationId: auth.org.id,
    teamId,
  });
  const keptAtOf = db.agentMemory
    .findFirst({ where: promiseWhere, select: { keptAt: true } })
    .pipe(
      Effect.flatMap((row) =>
        row === null
          ? Effect.fail(new CallPromiseNotFoundError({ callId, memoryId }))
          : Effect.succeed(Option.fromNullable(row.keptAt)),
      ),
    );
  const earlier = yield* keptAtOf;

  if (Option.isSome(earlier)) return { keptAt: earlier.value.getTime() };

  const keptAt = new Date(yield* Clock.currentTimeMillis);

  yield* Effect.annotateCurrentSpan({ "call.id": callId, "call.promise.memory_id": memoryId });

  return yield* keepCounterpartPromise({
    callId,
    keptAt,
    memoryId,
    organizationId: auth.org.id,
    provenance: {
      source: {
        sourceKind: "call",
        callId,
        postId,
        transcriptVersion: call.summaryTranscriptVersion ?? call.transcriptVersion,
        segment: null,
      },
      authorMemberId: auth.member.id,
      observedAt: keptAt,
      quote: null,
    },
    subject: {
      memberId: auth.member.id,
      orgId: auth.org.id,
      userId: auth.user.id,
      circleId: teamId,
    },
    via: "tap",
  }).pipe(
    Effect.as({ keptAt: keptAt.getTime() }),
    Effect.catchTag("MemoryNotFoundError", () =>
      keptAtOf.pipe(
        Effect.flatMap(
          Option.match({
            onNone: () => Effect.fail(new CallPromiseNotFoundError({ callId, memoryId })),
            onSome: (at) => Effect.succeed({ keptAt: at.getTime() }),
          }),
        ),
      ),
    ),
  );
});
