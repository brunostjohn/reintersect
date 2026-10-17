import type { ConnectObjectKind, ConnectOp } from "@reintersect/database/generatedClient";
import type { ApplyDeliveryError } from "#connect/types";
import { PrismaService } from "@reintersect/database";
import { ensureTeamHeadMany } from "@reintersect/database/turnState";
import {
  documentNode,
  MentionIdSchema,
  makeMentionNode,
  paragraphNode,
  textNode,
} from "@reintersect/tiptap/isomorphic";
import { createAllDbsLayer, REINTERSECT_ORG_ID } from "@reintersect/zero/test";
import { Array, Context, Effect, Layer, Match, Ref } from "effect";
import { startsWith } from "effect/String";
import {
  ApplyOutcome,
  ConnectAppliers,
  ConnectApplyPeerTerminalError,
  ConnectApplyRateLimitedError,
  ConnectApplyRetryableError,
  ConnectApplyRowTerminalError,
} from "#connect/types";

export const CONNECTION_ID = "connect-test-connection";

export const HOST_PEER_ID = "connect-test-host";

export const TARGET_PEER_ID = "connect-test-target";

export const SLACK_PEER_ID = "connect-test-slack";

export const OTHER_OWNER = "other-host:1:abc";

export class AppliedCalls extends Context.Tag("@reintersect/background-jobs/connect/AppliedCalls")<
  AppliedCalls,
  Ref.Ref<ReadonlyArray<string>>
>() {}

const scripted = (sourceRowId: string): Effect.Effect<ApplyOutcome, ApplyDeliveryError> =>
  Match.value(sourceRowId).pipe(
    Match.when(startsWith("skipped"), () =>
      Effect.succeed(ApplyOutcome.skipped({ reason: "source_missing" })),
    ),
    Match.when(startsWith("retryable"), () =>
      Effect.fail(new ConnectApplyRetryableError({ code: "timeout" })),
    ),
    Match.when(startsWith("rateLimited"), () =>
      Effect.fail(new ConnectApplyRateLimitedError({ retryAfterMs: 20_000 })),
    ),
    Match.when(startsWith("rowTerminal"), () =>
      Effect.fail(new ConnectApplyRowTerminalError({ code: "msg_too_long" })),
    ),
    Match.when(startsWith("peerTerminal"), () =>
      Effect.fail(new ConnectApplyPeerTerminalError({ code: "token_revoked" })),
    ),
    Match.orElse(() => Effect.succeed(ApplyOutcome.delivered())),
  );

const FakeAppliers = Layer.effect(
  ConnectAppliers,
  Effect.gen(function* () {
    const calls = yield* AppliedCalls;

    const applier = (kind: string) => ({
      apply: ({ delivery }: { readonly delivery: { readonly sourceRowId: string } }) =>
        Ref.update(calls, Array.append(`${kind}:${delivery.sourceRowId}`)).pipe(
          Effect.zipRight(scripted(delivery.sourceRowId)),
        ),
    });

    return {
      reintersect: applier("reintersect"),
      slack: applier("slack"),
      discord: applier("discord"),
    };
  }),
);

export const connectTestLayer = FakeAppliers.pipe(
  Layer.provideMerge(Layer.effect(AppliedCalls, Ref.make<ReadonlyArray<string>>([]))),
  Layer.provideMerge(createAllDbsLayer({ seed: true })),
);

export const appliedCalls = Effect.flatMap(AppliedCalls, Ref.get);

export const seedConnection = Effect.gen(function* () {
  const db = yield* PrismaService;

  yield* db.team.createMany({
    data: [
      {
        id: "connect-host-team",
        name: "Host",
        emoji: "🤝",
        slug: "connect-host-team",
        orgId: REINTERSECT_ORG_ID,
      },
      {
        id: "connect-peer-team",
        name: "Peer",
        emoji: "🤝",
        slug: "connect-peer-team",
        orgId: REINTERSECT_ORG_ID,
      },
    ],
  });
  yield* ensureTeamHeadMany(["connect-host-team", "connect-peer-team"]);
  yield* db.teamConnection.create({
    data: {
      id: CONNECTION_ID,
      status: "active",
      hostPeerId: HOST_PEER_ID,
      secret: { create: { linkNonce: "nonce" } },
    },
  });
  yield* db.teamConnectionPeer.createMany({
    data: [
      {
        id: HOST_PEER_ID,
        connectionId: CONNECTION_ID,
        kind: "reintersect",
        role: "host",
        status: "active",
        teamId: "connect-host-team",
        displayName: "Host",
      },
      {
        id: TARGET_PEER_ID,
        connectionId: CONNECTION_ID,
        kind: "reintersect",
        role: "peer",
        status: "active",
        teamId: "connect-peer-team",
        displayName: "Peer",
      },
      {
        id: SLACK_PEER_ID,
        connectionId: CONNECTION_ID,
        kind: "slack",
        role: "peer",
        status: "active",
        chatChannelId: "C123",
        displayName: "#launch",
      },
    ],
  });
});

export interface SeedDelivery {
  readonly sourceRowId: string;
  readonly objectKind?: ConnectObjectKind;
  readonly op?: ConnectOp;
  readonly externalEventId?: string;
  readonly attempts?: number;
  readonly attemptStartedAt?: Date;
  readonly createdAt?: Date;
}

export const insertDeliveries = (targetPeerId: string, rows: ReadonlyArray<SeedDelivery>) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    return yield* Effect.forEach(rows, (row) =>
      db.connectDelivery.create({
        data: {
          connectionId: CONNECTION_ID,
          sourcePeerId: HOST_PEER_ID,
          targetPeerId,
          objectKind: row.objectKind ?? "post",
          op: row.op ?? "insert",
          sourceRowId: row.sourceRowId,
          sourceRootId: row.sourceRowId,
          externalEventId: row.externalEventId,
          attempts: row.attempts,
          attemptStartedAt: row.attemptStartedAt,
          createdAt: row.createdAt,
        },
      }),
    );
  });

export const deliveryStates = (targetPeerId: string) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    return yield* db.connectDelivery.findMany({
      where: { targetPeerId },
      orderBy: { id: "asc" },
      select: { sourceRowId: true, state: true, attempts: true, lastErrorCode: true },
    });
  });

export const loadPeer = (peerId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.teamConnectionPeer.findUniqueOrThrow({ where: { id: peerId } }),
  );

export const UNSHARED_QUOTE_TEXT = "A quote from a conversation that is not shared here";

export const CROSS_CIRCLE_SECRETS = /Acquisition|acquisition|Secret board|secret-board|40M/;

export interface CrossCircleDocumentOptions {
  readonly privatePostId: string;
  readonly privateTeamId: string;
  readonly sharedPostId: string;
}

export const crossCircleDocument = ({
  privatePostId,
  privateTeamId,
  sharedPostId,
}: CrossCircleDocumentOptions) =>
  documentNode([
    paragraphNode([
      textNode("Compare "),
      makeMentionNode({
        itemType: "post",
        id: MentionIdSchema.make(privatePostId),
        text: "Acquisition shortlist",
        emoji: null,
        contextLabel: "Secret board",
      }),
      textNode(" with "),
      makeMentionNode({
        itemType: "post",
        id: MentionIdSchema.make(sharedPostId),
        text: "Launch plan",
        emoji: null,
        contextLabel: "Launch",
      }),
      textNode(" from "),
      makeMentionNode({
        itemType: "circle",
        id: MentionIdSchema.make(privateTeamId),
        text: "Secret board",
        emoji: null,
      }),
      textNode(" and "),
      {
        type: "externalReference",
        attrs: {
          provider: "reintersect",
          identifier: `post:${privatePostId}`,
          url: `https://app.reintersect.com/circles/secret-board/conversation/${privatePostId}`,
          title: "Acquisition shortlist",
        },
      },
    ]),
    {
      type: "quote",
      attrs: {
        source: { kind: "post", id: privatePostId },
        anchor: { exact: "price", prefix: "", suffix: "", start: 0 },
      },
      content: [paragraphNode([textNode("The acquisition price is 40M")])],
    },
  ]);
