import type { PlacementRequest } from "@reintersect/chat-structuring/simulate";
import type { PlacementLogRow } from "#circleChat/place/logRows";
import { createId } from "@paralleldrive/cuid2";
import { relativeAge, STRUCTURING_CONTRACT_VERSION } from "@reintersect/chat-structuring/contract";
import { PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import { Array, Effect } from "effect";
import { writePlacementLogRows } from "#circleChat/place/log";

export interface PlacementInputSnapshot {
  readonly teamId: string;
  readonly requestKey: string;
  readonly pass: PlacementRequest["pass"];
  readonly atMs: number;
  readonly messageIds: ReadonlyArray<string>;
  readonly postIds: ReadonlyArray<string>;
  readonly input: string;
}

export const placementInputSnapshot = (
  teamId: string,
  request: PlacementRequest,
): PlacementInputSnapshot => {
  const cardMessages = Array.flatMap(request.cards, ({ lastMessages }) => lastMessages);

  return {
    teamId,
    requestKey: request.batchId,
    pass: request.pass,
    atMs: request.atMs,
    messageIds: Array.dedupe(
      Array.map([...request.stream, ...request.lookahead, ...cardMessages], ({ id }) => id),
    ),
    postIds: Array.map(request.cards, ({ id }) => id),
    input: JSON.stringify({
      at: new Date(request.atMs).toISOString(),
      targetIds: Array.map(request.targets, ({ id }) => id),
      stream: request.stream,
      lookahead: request.lookahead,
      labels: Array.map(Array.fromIterable(request.labels), ([messageId, label]) => ({
        messageId,
        ...label,
      })),
      cards: Array.map(request.cards, (card) => ({
        ...card,
        lastActive: relativeAge(Date.parse(card.lastActivityAt), request.atMs),
      })),
    }),
  };
};

const writePlacementInputSnapshot = Effect.fn("circleChat.log.writeSnapshot")(function* (
  snapshot: PlacementInputSnapshot,
) {
  const db = yield* PrismaService;

  return yield* db.$executeRaw(Prisma.sql`
    INSERT INTO "PlacementInputSnapshot" (
      "id", "teamId", "requestKey", "pass", "contractVersion", "at", "messageIds", "postIds",
      "input", "createdAt"
    )
    VALUES (
      ${createId()}, ${snapshot.teamId}, ${snapshot.requestKey}, ${snapshot.pass},
      ${STRUCTURING_CONTRACT_VERSION}, to_timestamp(${snapshot.atMs} / 1000.0) AT TIME ZONE 'UTC',
      ${[...snapshot.messageIds]}::text[], ${[...snapshot.postIds]}::text[],
      ${snapshot.input}::jsonb, (now() AT TIME ZONE 'UTC')
    )
    ON CONFLICT ("requestKey") DO NOTHING
  `);
});

export interface WritePlacementInputsOptions {
  readonly snapshot: PlacementInputSnapshot;
  readonly rows: ReadonlyArray<PlacementLogRow>;
}

export const writePlacementInputs = Effect.fn("circleChat.log.writeInputs")(function* ({
  snapshot,
  rows,
}: WritePlacementInputsOptions) {
  const db = yield* PrismaService;

  yield* db.$transaction(
    Effect.all([writePlacementInputSnapshot(snapshot), writePlacementLogRows(rows)], {
      discard: true,
    }),
  );
});
