import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  FABIA_USER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Effect } from "effect";
import { decodeApiKeyRevokeBody, sanitizeAuthBefore } from "./apiKeyHooks";

const KEY_ID = createId();
const CROSS_USER_KEY_ID = createId();
const CROSS_MEMBER_KEY_ID = createId();
const MALFORMED_METADATA_KEY_ID = createId();
const loadSession = Effect.succeed({
  session: { activeOrganizationId: REINTERSECT_ORG_ID },
  user: { id: BRUNO_USER_ID },
});
const TEST_LAYER = createAllDbsLayer({ seed: true });

describe("API-key revoke hook", () => {
  it.effect("accepts the exact revoke update body", () =>
    Effect.gen(function* () {
      const body = yield* decodeApiKeyRevokeBody({ enabled: false, keyId: KEY_ID });

      expect(body).toEqual({ enabled: false, keyId: KEY_ID });
    }),
  );

  it.effect("authorizes the owned key and conceals every inaccessible key", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* Effect.forEach(
        [
          {
            id: KEY_ID,
            key: "owned-key-hash",
            metadata: JSON.stringify({ access: "read", memberId: BRUNO_MEMBER_ID }),
            userId: BRUNO_USER_ID,
          },
          {
            id: CROSS_USER_KEY_ID,
            key: "cross-user-key-hash",
            metadata: JSON.stringify({ access: "read", memberId: BRUNO_MEMBER_ID }),
            userId: FABIA_USER_ID,
          },
          {
            id: CROSS_MEMBER_KEY_ID,
            key: "cross-member-key-hash",
            metadata: JSON.stringify({ access: "read", memberId: FABIA_MEMBER_ID }),
            userId: BRUNO_USER_ID,
          },
          {
            id: MALFORMED_METADATA_KEY_ID,
            key: "malformed-metadata-key-hash",
            metadata: "{not-json}",
            userId: BRUNO_USER_ID,
          },
        ],
        (data) => db.apikey.create({ data }),
        { discard: true },
      );

      const owned = yield* sanitizeAuthBefore({
        body: { enabled: false, keyId: KEY_ID },
        loadSession,
        path: "/api-key/update",
      });

      expect(owned).toEqual({ enabled: false, keyId: KEY_ID });

      yield* Effect.forEach(
        [CROSS_USER_KEY_ID, CROSS_MEMBER_KEY_ID, MALFORMED_METADATA_KEY_ID],
        Effect.fn("auth.apiKey.testConcealedRevoke")(function* (keyId) {
          const error = yield* sanitizeAuthBefore({
            body: { enabled: false, keyId },
            loadSession,
            path: "/api-key/update",
          }).pipe(Effect.flip);

          expect(error.statusCode).toBe(404);
          expect(error.body?.message).toBe("API key not found");
        }),
        { discard: true },
      );
    }).pipe(Effect.provide(TEST_LAYER)),
  );

  it.effect("rejects deletion before loading a session", () =>
    Effect.gen(function* () {
      const error = yield* sanitizeAuthBefore({
        body: { keyId: KEY_ID },
        loadSession: Effect.dieMessage("delete must not load a session"),
        path: "/api-key/delete",
      }).pipe(Effect.flip);

      expect(error.statusCode).toBe(400);
      expect(error.body?.message).toBe("API keys are immutable");
    }).pipe(Effect.provide(TEST_LAYER)),
  );

  it.effect("rejects every update shape other than exact revocation", () =>
    Effect.gen(function* () {
      const invalidBodies = [
        { keyId: KEY_ID },
        { enabled: true, keyId: KEY_ID },
        { enabled: false },
        { enabled: false, keyId: KEY_ID, name: "Renamed" },
        { enabled: false, keyId: KEY_ID, metadata: {} },
        { enabled: false, keyId: KEY_ID, userId: "different-user" },
      ];

      yield* Effect.forEach(
        invalidBodies,
        Effect.fn("auth.apiKey.testInvalidRevokeBody")(function* (body) {
          const error = yield* decodeApiKeyRevokeBody(body).pipe(Effect.flip);

          expect(error.statusCode).toBe(400);
          expect(error.body?.message).toBe("API keys may only be revoked");
        }),
        { discard: true },
      );
    }),
  );
});
