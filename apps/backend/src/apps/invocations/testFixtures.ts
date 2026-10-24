import type { AppInteractiveDeliveryError } from "@reintersect/effect/services";
import type { RunAppCommandArgsSchema } from "@reintersect/zero/mutations";
import { Headers } from "@effect/platform";
import { createId } from "@paralleldrive/cuid2";
import {
  ALL_HANDS_TEAM_ID,
  FABIA_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import { createUlid } from "@reintersect/database/ulid";
import { AppInteractiveDeliveries, RedisClientService } from "@reintersect/effect/services";
import { Clock, Duration, Effect, Layer, Ref, Schema, TestClock } from "effect";
import { runInServerTransaction } from "#__test__/serverTransaction";
import {
  BlocksTestLayer,
  blocksManifest,
  goNoGoRender,
  seedBlocksApp,
} from "#apps/blocks/testFixtures";
import { actingAs, type MEMBER } from "#apps/registry/testFixtures";
import { CircleChatStructuringScheduler } from "#circleChat/scheduling";
import { appInvocationServerMutators } from "#mutations/server/appInvocation";
import { AppInvocationsRPCLive } from "./handlers";
import { AppInvocationsRPC } from "./rpc";

export const ACTION_ID = "create-issue";

export interface InvocationCall {
  readonly type: "command.run" | "messageAction.run";
  readonly installId: string;
  readonly actorMemberId?: string;
  readonly data: unknown;
}

export type InvocationReply = Effect.Effect<unknown, AppInteractiveDeliveryError>;

export const DEFERRED = { deferredVisibility: "private" } as const;

export const DEFERRED_PUBLICLY = { deferredVisibility: "public" } as const;

export const DEFERRED_STREAMING = { deferredVisibility: "private", streaming: true } as const;

const isDeferral = Schema.is(
  Schema.Struct({
    deferredVisibility: Schema.Literal("public", "private"),
    streaming: Schema.optional(Schema.Boolean),
  }),
);

const BlockInsertCallSchema = Schema.Struct({
  data: Schema.Struct({ props: Schema.Struct({ question: Schema.String }) }),
});

export class FakeInvocationApp extends Effect.Service<FakeInvocationApp>()(
  "@reintersect/backend/test/FakeInvocationApp",
  {
    effect: Effect.gen(function* () {
      const calls = yield* Ref.make<ReadonlyArray<InvocationCall>>([]);
      const reply = yield* Ref.make<InvocationReply>(Effect.succeed({ visibility: "public" }));

      return { calls, reply };
    }),
  },
) {}

const deliver =
  (fake: FakeInvocationApp, type: InvocationCall["type"]) =>
  (options: Omit<InvocationCall, "type">) =>
    Ref.update(fake.calls, (all) => [...all, { ...options, type }]).pipe(
      Effect.andThen(Ref.get(fake.reply)),
      Effect.flatten,
      Effect.map((result) =>
        isDeferral(result)
          ? {
              _tag: "Deferred" as const,
              deliveryId: createId(),
              visibility: result.deferredVisibility,
              streaming: result.streaming === true,
            }
          : { _tag: "Completed" as const, deliveryId: createId(), result },
      ),
    );

const FakeDeliveriesLive = Layer.effect(
  AppInteractiveDeliveries,
  Effect.map(
    FakeInvocationApp,
    (fake) =>
      ({
        commandRun: deliver(fake, "command.run"),
        messageActionRun: deliver(fake, "messageAction.run"),
        blockInsert: (call: unknown) =>
          Schema.decodeUnknown(BlockInsertCallSchema)(call).pipe(
            Effect.map(({ data }) => ({
              _tag: "Completed" as const,
              deliveryId: createId(),
              result: {
                state: { status: data.props.question },
                ...goNoGoRender(data.props.question),
              },
            })),
          ),
      }) as never,
  ),
);

const FakeRedisLive = Layer.effect(
  RedisClientService,
  Effect.map(
    Ref.make<Readonly<Record<string, string>>>({}),
    (values) =>
      ({
        get: (key: string) => Effect.map(Ref.get(values), (stored) => stored[key] ?? null),
        has: (key: string) => Effect.map(Ref.get(values), (stored) => key in stored),
        set: (key: string, value: string) =>
          Ref.update(values, (stored) => ({ ...stored, [key]: value })),
        setIfAbsent: (key: string, value: string) =>
          Ref.modify(values, (stored) =>
            key in stored ? [false, stored] : [true, { ...stored, [key]: value }],
          ),
        getAndDelete: (key: string) =>
          Ref.modify(values, ({ [key]: taken, ...rest }) => [taken ?? null, rest]),
        delete: (key: string) => Ref.update(values, ({ [key]: _removed, ...rest }) => rest),
      }) as never,
  ),
);

export const InvocationsTestLayer = Layer.mergeAll(
  BlocksTestLayer,
  FakeRedisLive,
  FakeDeliveriesLive.pipe(Layer.provideMerge(FakeInvocationApp.Default)),
  Layer.succeed(CircleChatStructuringScheduler, {
    schedule: () => Effect.void,
    steerRun: () => Effect.void,
  }),
);

export const DEPLOY_COMMAND = {
  name: "deploy",
  description: "Deploy a service",
  options: [
    { name: "service", description: "Service", type: "string", required: true },
    {
      name: "env",
      description: "Environment",
      type: "choice",
      required: true,
      choices: [
        { value: "prod", label: "Production" },
        { value: "staging", label: "Staging" },
      ],
    },
  ],
} as const;

export const seedInvocationApp = (context: "message" | "thread" | "conversation" = "message") =>
  seedBlocksApp(
    blocksManifest({
      commands: [DEPLOY_COMMAND],
      messageActions: [{ id: ACTION_ID, label: "Create issue", context }],
    }),
  );

export const inviteApp = Effect.fn("test.inviteApp")(function* (
  installId: string,
  circleId = ALL_HANDS_TEAM_ID,
) {
  const db = yield* PrismaService;

  yield* db.appEventSubscription.create({
    data: { installId, type: "circle.invited", teamId: circleId },
  });
});

export const paragraphDocument = (text: string) => ({
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text }] }],
});

interface SeedChatMessageOptions {
  readonly postId?: string;
  readonly text?: string;
  readonly replyToMessageId?: string;
}

export const seedChatMessage = Effect.fn("test.seedChatMessage")(function* (
  options: SeedChatMessageOptions = {},
) {
  const db = yield* PrismaService;

  yield* TestClock.adjust(Duration.millis(10));

  const id = createId();
  const nowMs = yield* Clock.currentTimeMillis;
  const createdAt = new Date(nowMs);

  yield* db.teamMessageBoardPostComment.create({
    data: {
      id,
      postId: options.postId ?? null,
      teamId: ALL_HANDS_TEAM_ID,
      authorId: FABIA_MEMBER_ID,
      content: paragraphDocument(options.text ?? "Checkout is down"),
      filing: options.postId === undefined ? "pending" : "explicit",
      replyToMessageId: options.replyToMessageId ?? null,
      createdAt,
    },
  });
  yield* db.circleStreamEntry.create({
    data: {
      id: createUlid(nowMs),
      teamId: ALL_HANDS_TEAM_ID,
      kind: "message",
      messageId: id,
      createdAt,
    },
  });

  return id;
});

export const seedConversation = Effect.fn("test.seedConversation")(function* () {
  const db = yield* PrismaService;

  const post = yield* db.teamMessageBoardPost.create({
    data: {
      title: paragraphDocument("Checkout is down"),
      content: paragraphDocument("Payments fail with a 500"),
      teamId: ALL_HANDS_TEAM_ID,
      authorId: FABIA_MEMBER_ID,
    },
    select: { id: true },
  });

  return post.id;
});

type WrittenTable =
  | "AppInvocation"
  | "TeamMessageBoardPostComment"
  | "CircleStreamEntry"
  | "MemberChatMessage"
  | "IntegrationBlock";

interface WritingTransactionOptions {
  readonly table: WrittenTable;
  readonly id: string;
}

const WriterRowsSchema = Schema.Tuple(Schema.Struct({ xid: Schema.String }));

export const writingTransaction = Effect.fn("test.writingTransaction")(function* ({
  table,
  id,
}: WritingTransactionOptions) {
  const db = yield* PrismaService;

  const rows = yield* db.$queryRaw(
    Prisma.sql`SELECT xmin::text AS xid FROM ${Prisma.raw(`"${table}"`)} WHERE "id" = ${id}`,
  );
  const [row] = yield* Schema.decodeUnknown(WriterRowsSchema)(rows);

  return row.xid;
});

const runActionHandler = AppInvocationsRPC.accessHandler("RunAppMessageAction").pipe(
  Effect.provide(AppInvocationsRPCLive),
);

const shareHandler = AppInvocationsRPC.accessHandler("ShareAppInvocation").pipe(
  Effect.provide(AppInvocationsRPCLive),
);

type CommandPayload = Omit<typeof RunAppCommandArgsSchema.Type, "id">;
type ActionPayload = Parameters<Effect.Effect.Success<typeof runActionHandler>>[0];

export const runCommandAs = (member: typeof MEMBER, payload: CommandPayload) =>
  Effect.suspend(() => {
    const invocationId = createId();

    return runInServerTransaction(
      appInvocationServerMutators.runCommand.effect({
        args: { id: invocationId, ...payload },
        ctx: { memberId: member.memberId, userId: member.userId, orgId: REINTERSECT_ORG_ID },
      }),
    ).pipe(Effect.as({ invocationId }));
  });

export const runActionAs = (member: typeof MEMBER, payload: ActionPayload) =>
  Effect.flatMap(runActionHandler.pipe(Effect.provide(actingAs(member))), (run) =>
    run(payload, Headers.empty),
  );

export const shareAs = (member: typeof MEMBER, invocationId: string) =>
  Effect.flatMap(shareHandler.pipe(Effect.provide(actingAs(member))), (share) =>
    share({ invocationId }, Headers.empty),
  );
