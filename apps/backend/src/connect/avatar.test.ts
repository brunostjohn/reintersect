import type { HttpServerResponse } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { PrismaService } from "@reintersect/database";
import { BRUNO_MEMBER_ID, BRUNO_USER_ID } from "@reintersect/database/seedIds";
import { NotFoundError } from "@reintersect/effect/errors";
import { S3Service } from "@reintersect/effect/services";
import { deriveAvatarKey } from "@reintersect/effect/utils";
import { Array, Effect, Ref } from "effect";
import { createServerTestLayer } from "#__test__/index";
import { CONNECT_AVATAR_CACHE_CONTROL, resolveConnectAvatar } from "./avatar";
import { createHostConnection } from "./peers";
import { BRUNO_OWNER_FABIA_MEMBER, BRUNO_PAID, seedHostCircle } from "./testFixtures";

const TestLayer = createServerTestLayer({ seed: true });

const AVATAR_BYTES = new Uint8Array([1, 2, 3, 4]);

const AVATAR_NOT_FOUND = new NotFoundError({ message: "Avatar not found" });

const seedConnection = Effect.gen(function* () {
  const teamId = yield* seedHostCircle(BRUNO_OWNER_FABIA_MEMBER);

  const { connection, hostPeerId } = yield* createHostConnection({
    paid: BRUNO_PAID,
    teamId,
    backfill: "none",
  });

  return { nonce: connection.secret.linkNonce, hostPeerId };
});

const withRecordedReads = <A, E, R>(effect: Effect.Effect<A, E, R>) =>
  Effect.gen(function* () {
    const s3 = yield* S3Service;
    const reads = yield* Ref.make(Array.empty<string>());

    const result = yield* effect.pipe(
      Effect.provideService(S3Service, {
        ...s3,
        readFile: ({ key }) => Ref.update(reads, Array.append(key)).pipe(Effect.as(AVATAR_BYTES)),
      }),
    );

    return { result, reads: yield* Ref.get(reads) };
  });

const setBrunoImage = (image: string, imageTransformedAt: Date | null) =>
  Effect.flatMap(PrismaService, (db) =>
    db.user.update({ where: { id: BRUNO_USER_ID }, data: { image, imageTransformedAt } }),
  );

const bodyBytes = (response: HttpServerResponse.HttpServerResponse) =>
  response.body._tag === "Uint8Array" ? response.body.body : undefined;

describe("resolveConnectAvatar", () => {
  it.effect("streams the 128 px variant for a member of a connected circle", () =>
    Effect.gen(function* () {
      const { nonce } = yield* seedConnection;

      yield* setBrunoImage("users/bruno.png", new Date("2026-09-01T00:00:00.000Z"));

      const key = deriveAvatarKey({ nonce, actorId: BRUNO_MEMBER_ID });
      const { result, reads } = yield* withRecordedReads(
        resolveConnectAvatar({ actorId: BRUNO_MEMBER_ID, key }),
      );

      expect(reads).toEqual(["users/bruno.png__v/w128.webp"]);
      expect(result.status).toBe(200);
      expect(result.headers["cache-control"]).toBe(CONNECT_AVATAR_CACHE_CONTROL);
      expect(result.body.contentType).toBe("image/webp");
      expect(bodyBytes(result)).toEqual(AVATAR_BYTES);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("streams the 128 px JPEG when asked for a format any image decoder can read", () =>
    Effect.gen(function* () {
      const { nonce } = yield* seedConnection;

      yield* setBrunoImage("users/bruno.png", new Date("2026-09-01T00:00:00.000Z"));

      const key = deriveAvatarKey({ nonce, actorId: BRUNO_MEMBER_ID });
      const { result, reads } = yield* withRecordedReads(
        resolveConnectAvatar({ actorId: BRUNO_MEMBER_ID, key, format: "jpeg" }),
      );
      const unplanned = yield* withRecordedReads(
        Effect.flip(resolveConnectAvatar({ actorId: BRUNO_MEMBER_ID, key, format: "avif" })),
      );

      expect(reads).toEqual(["users/bruno.png__v/w128.jpeg"]);
      expect(result.body.contentType).toBe("image/jpeg");
      expect(result.headers["cache-control"]).toBe(CONNECT_AVATAR_CACHE_CONTROL);
      expect(unplanned).toEqual({ result: AVATAR_NOT_FOUND, reads: [] });
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("streams the original when the image pipeline has not produced variants", () =>
    Effect.gen(function* () {
      const { nonce } = yield* seedConnection;

      yield* setBrunoImage("users/bruno.png", null);

      const key = deriveAvatarKey({ nonce, actorId: BRUNO_MEMBER_ID });
      const { result, reads } = yield* withRecordedReads(
        resolveConnectAvatar({ actorId: BRUNO_MEMBER_ID, key }),
      );

      expect(reads).toEqual(["users/bruno.png"]);
      expect(result.body.contentType).toBe("image/png");
      expect(result.headers["cache-control"]).toBe("no-store");
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("returns not found for a wrong key without reading storage", () =>
    Effect.gen(function* () {
      const { nonce } = yield* seedConnection;

      yield* setBrunoImage("users/bruno.png", null);

      const key = deriveAvatarKey({ nonce, actorId: BRUNO_MEMBER_ID });
      const { result, reads } = yield* withRecordedReads(
        Effect.flip(resolveConnectAvatar({ actorId: BRUNO_MEMBER_ID, key: `${key}x` })),
      );
      const unknownActor = yield* Effect.flip(resolveConnectAvatar({ actorId: createId(), key }));

      expect(reads).toEqual([]);
      expect(result).toEqual(AVATAR_NOT_FOUND);
      expect(unknownActor).toEqual(AVATAR_NOT_FOUND);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("accepts a key from any connected circle the member belongs to", () =>
    Effect.gen(function* () {
      const first = yield* seedConnection;
      const second = yield* seedConnection;

      yield* setBrunoImage("users/bruno.png", null);

      const firstKey = deriveAvatarKey({ nonce: first.nonce, actorId: BRUNO_MEMBER_ID });
      const secondKey = deriveAvatarKey({ nonce: second.nonce, actorId: BRUNO_MEMBER_ID });

      const viaFirst = yield* withRecordedReads(
        resolveConnectAvatar({ actorId: BRUNO_MEMBER_ID, key: firstKey }),
      );
      const viaSecond = yield* withRecordedReads(
        resolveConnectAvatar({ actorId: BRUNO_MEMBER_ID, key: secondKey }),
      );

      expect(viaFirst.result.status).toBe(200);
      expect(viaSecond.result.status).toBe(200);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("redirects to an external actor's avatar through its source peer", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const { nonce, hostPeerId } = yield* seedConnection;
      const actor = yield* db.actor.create({
        data: {
          id: createId(),
          kind: "external",
          sourcePeerId: hostPeerId,
          externalUserId: "U123",
          displayName: "Ada from Partner",
          avatarUrl: "https://avatars.example.com/ada.png",
        },
      });

      const key = deriveAvatarKey({ nonce, actorId: actor.id });
      const response = yield* resolveConnectAvatar({ actorId: actor.id, key });
      const wrongNonceKey = yield* Effect.flip(
        resolveConnectAvatar({
          actorId: actor.id,
          key: deriveAvatarKey({ nonce: `${nonce}x`, actorId: actor.id }),
        }),
      );

      expect(response.status).toBe(302);
      expect(response.headers.location).toBe("https://avatars.example.com/ada.png");
      expect(wrongNonceKey).toEqual(AVATAR_NOT_FOUND);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("returns not found when the actor has no avatar", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const { nonce, hostPeerId } = yield* seedConnection;
      const actor = yield* db.actor.create({
        data: {
          id: createId(),
          kind: "external",
          sourcePeerId: hostPeerId,
          externalUserId: "U456",
          displayName: "No face",
        },
      });

      const error = yield* Effect.flip(
        resolveConnectAvatar({
          actorId: actor.id,
          key: deriveAvatarKey({ nonce, actorId: actor.id }),
        }),
      );

      expect(error).toEqual(AVATAR_NOT_FOUND);
    }).pipe(Effect.provide(TestLayer)),
  );
});
