import type { PublicLink } from "@reintersect/database/generatedClient";
import type { PublicLinkMedia } from "@reintersect/effect/types";
import { Buffer } from "node:buffer";
import { AgentMemory } from "@reintersect/agent-memory";
import { PrismaService } from "@reintersect/database";
import { PublicLinkTooLargeError } from "@reintersect/effect/errors";
import {
  PublicDecisionPayloadSchema,
  PublicPassportPayloadSchema,
  PublicPostPayloadSchema,
} from "@reintersect/effect/types";
import { Effect, Match, Option, Schedule, Schema } from "effect";
import { buildChatSnapshot } from "./chat";
import { buildDecisionSnapshot } from "./decision";
import { buildPassportSnapshot } from "./passport";
import { buildPostSnapshot } from "./post";

export const PUBLIC_LINK_SNAPSHOT_MAX_BYTES = 2_000_000;

const SNAPSHOT_WRITE_RETRY = Schedule.exponential("200 millis").pipe(
  Schedule.jittered,
  Schedule.intersect(Schedule.recurs(3)),
);

export interface BuildPublicLinkSnapshotOptions {
  readonly link: Pick<
    PublicLink,
    | "kind"
    | "postId"
    | "agentConversationId"
    | "passportMemberId"
    | "organizationId"
    | "includeReplies"
    | "includePeople"
  >;
  readonly token: string;
}

export const buildPublicLinkSnapshot = Effect.fn("publicLinks.snapshot.build")(function* ({
  link,
  token,
}: BuildPublicLinkSnapshotOptions) {
  const snapshot = yield* Match.value(link.kind).pipe(
    Match.when("post", () =>
      Effect.flatMap(buildPostSnapshot({ link, token }), ({ payload, media }) =>
        Schema.encode(Schema.parseJson(PublicPostPayloadSchema))(payload).pipe(
          Effect.orDie,
          Effect.map((encoded) => ({ json: encoded, media, sourceCount: Option.none<number>() })),
        ),
      ),
    ),
    Match.when("decision", () =>
      Effect.flatMap(buildDecisionSnapshot({ link, token }), ({ payload, media }) =>
        Schema.encode(Schema.parseJson(PublicDecisionPayloadSchema))(payload).pipe(
          Effect.orDie,
          Effect.map((encoded) => ({ json: encoded, media, sourceCount: Option.none<number>() })),
        ),
      ),
    ),
    Match.when("agentChat", () =>
      Effect.map(buildChatSnapshot({ link, token }), ({ payload, media }) => ({
        json: JSON.stringify(payload),
        media,
        sourceCount: Option.none<number>(),
      })),
    ),
    Match.when("passport", () =>
      Effect.flatMap(buildPassportSnapshot({ link, token }), ({ payload, nodeCount }) =>
        Schema.encode(Schema.parseJson(PublicPassportPayloadSchema))(payload).pipe(
          Effect.orDie,
          Effect.map((encoded) => ({
            json: encoded,
            media: [],
            sourceCount: Option.some(nodeCount),
          })),
        ),
      ).pipe(Effect.provide(AgentMemory.DefaultWithoutDependencies)),
    ),
    Match.exhaustive,
  );
  const bytes = Buffer.byteLength(snapshot.json);

  yield* Effect.annotateCurrentSpan({ "publicLink.kind": link.kind, "publicLink.bytes": bytes });

  if (bytes > PUBLIC_LINK_SNAPSHOT_MAX_BYTES) return yield* new PublicLinkTooLargeError();

  return snapshot;
});

export interface WritePublicLinkSnapshotOptions {
  readonly publicLinkId: string;
  readonly token: string;
  readonly json: string;
  readonly media: ReadonlyArray<PublicLinkMedia>;
}

export const writePublicLinkSnapshot = Effect.fn("publicLinks.snapshot.write")(function* ({
  publicLinkId,
  token,
  json,
  media,
}: WritePublicLinkSnapshotOptions) {
  const db = yield* PrismaService;

  const snapshot = { token, payload: JSON.parse(json), media };

  yield* Effect.annotateCurrentSpan({ "publicLink.id": publicLinkId });
  yield* db.publicLinkSnapshot
    .upsert({
      where: { publicLinkId },
      create: { publicLinkId, ...snapshot },
      update: snapshot,
    })
    .pipe(
      Effect.retry({
        schedule: SNAPSHOT_WRITE_RETRY,
        while: ({ _tag }) =>
          _tag === "PrismaConnectionError" || _tag === "PrismaTransactionConflictError",
      }),
      Effect.tapErrorCause(() =>
        Effect.logError("Writing a public link snapshot failed, removing the link", {
          publicLinkId,
        }).pipe(Effect.andThen(db.publicLink.deleteMany({ where: { id: publicLinkId, token } }))),
      ),
    );
});
