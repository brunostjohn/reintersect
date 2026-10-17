import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { S3Service } from "@reintersect/effect/services";
import { deriveAvatarKey } from "@reintersect/effect/utils";
import { Effect } from "effect";
import { vi } from "vitest";
import { CONNECT_AVATAR_CACHE_CONTROL, resolveConnectAvatar } from "./avatar";

const KEY = "team-1/app-stream/stream-1/avatar.png";
const NONCE = "test-connection-nonce";
const STAMP = new Date("2026-10-16T00:00:00Z");

describe("authorized app stream avatar readiness", () => {
  it.effect("streams a fixed 128px variant only after the app stream is stamped", () =>
    Effect.gen(function* () {
      yield* Effect.forEach([null, STAMP], (avatarTransformedAt) =>
        Effect.gen(function* () {
          const readFile = vi.fn(() => Effect.succeed(new Uint8Array([1, 2, 3])));
          const prisma = {
            actor: {
              findUnique: () =>
                Effect.succeed({
                  id: "actor-1",
                  kind: "app",
                  displayName: null,
                  avatarUrl: null,
                  member: null,
                  sourcePeer: null,
                  appInstall: null,
                  externalWorkspaceName: null,
                  appStream: {
                    id: "stream-1",
                    name: "Stream",
                    avatarKey: KEY,
                    avatarTransformedAt,
                    avatarUrl: null,
                    avatarToolkitSlug: null,
                  },
                }),
            },
            teamConnectionSecret: { findMany: () => Effect.succeed([{ linkNonce: NONCE }]) },
          } as never;
          const response = yield* resolveConnectAvatar({
            actorId: "actor-1",
            key: deriveAvatarKey({ actorId: "actor-1", nonce: NONCE }),
          }).pipe(
            Effect.provideService(PrismaService, prisma),
            Effect.provideService(S3Service, { readFile } as never),
          );

          expect(readFile).toHaveBeenCalledWith({
            bucket: "apollo",
            key: avatarTransformedAt === null ? KEY : `${KEY}__v/w128.webp`,
          });
          expect(response.headers["cache-control"]).toBe(
            avatarTransformedAt === null ? "no-store" : CONNECT_AVATAR_CACHE_CONTROL,
          );
        }),
      );
    }),
  );

  it.effect("leaves provider avatars as external redirects even when a stale stamp exists", () =>
    Effect.gen(function* () {
      const readFile = vi.fn();
      const avatarUrl = "https://provider.test/logo.png";
      const response = yield* resolveConnectAvatar({
        actorId: "actor-1",
        key: deriveAvatarKey({ actorId: "actor-1", nonce: NONCE }),
      }).pipe(
        Effect.provideService(PrismaService, {
          actor: {
            findUnique: () =>
              Effect.succeed({
                id: "actor-1",
                kind: "app",
                displayName: null,
                avatarUrl: null,
                member: null,
                sourcePeer: null,
                appStream: {
                  id: "stream-1",
                  name: "Stream",
                  avatarKey: null,
                  avatarTransformedAt: STAMP,
                  avatarUrl,
                  avatarToolkitSlug: null,
                },
              }),
          },
          teamConnectionSecret: { findMany: () => Effect.succeed([{ linkNonce: NONCE }]) },
        } as never),
        Effect.provideService(S3Service, { readFile } as never),
      );

      expect(response.status).toBe(302);
      expect(response.headers.location).toBe(avatarUrl);
      expect(readFile).not.toHaveBeenCalled();
    }),
  );
});
