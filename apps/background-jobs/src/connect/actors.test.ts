import type { Prisma, TeamConnectionPeer } from "@reintersect/database/generatedClient";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { Effect, Layer } from "effect";
import { resolveExternalActor } from "#connect/actors";
import { externalActorRow } from "#testFixtures/actors";

const SOURCE_PEER = { id: "peer-source" } as TeamConnectionPeer;

const ORIGIN_ACTOR = externalActorRow({ id: "origin-actor", displayName: "Aaron Boodman" });

const STORED_PROFILE = {
  displayName: ORIGIN_ACTOR.displayName,
  avatarUrl: ORIGIN_ACTOR.avatarUrl,
  externalWorkspaceName: ORIGIN_ACTOR.externalWorkspaceName,
};

const actorFixture = (stored: Record<string, unknown> | null) => {
  const upserts: Array<Record<string, unknown>> = [];
  const layer = Layer.succeed(PrismaService, {
    actor: {
      findUnique: () => Effect.succeed(stored),
      upsert: (request: Record<string, unknown>) =>
        Effect.sync(() => {
          upserts.push(request);

          return { id: "actor-local" };
        }),
    },
  } as never);

  return { upserts, layer };
};

const resolve = resolveExternalActor({
  tx: {} as Prisma.TransactionClient,
  sourcePeer: SOURCE_PEER,
  originActor: ORIGIN_ACTOR,
  originOrgName: "Rocicorp",
  linkNonce: "nonce-1",
});

describe("resolveExternalActor", () => {
  it.effect("returns the stored actor without writing when its profile is unchanged", () => {
    const fixture = actorFixture({ id: "actor-local", ...STORED_PROFILE });

    return Effect.gen(function* () {
      expect(yield* resolve).toStrictEqual({ id: "actor-local" });
      expect(fixture.upserts).toStrictEqual([]);
    }).pipe(Effect.provide(fixture.layer));
  });

  it.effect("rewrites the profile when the origin renamed the person", () => {
    const fixture = actorFixture({ id: "actor-local", ...STORED_PROFILE, displayName: "Aaron" });

    return Effect.gen(function* () {
      yield* resolve;

      expect(fixture.upserts).toMatchObject([{ update: STORED_PROFILE }]);
    }).pipe(Effect.provide(fixture.layer));
  });

  it.effect("creates the actor the first time the person appears", () => {
    const fixture = actorFixture(null);

    return Effect.gen(function* () {
      expect(yield* resolve).toStrictEqual({ id: "actor-local" });
      expect(fixture.upserts).toMatchObject([
        {
          where: {
            sourcePeerId_externalUserId: {
              sourcePeerId: SOURCE_PEER.id,
              externalUserId: ORIGIN_ACTOR.id,
            },
          },
          create: { kind: "external", sourcePeerId: SOURCE_PEER.id, ...STORED_PROFILE },
        },
      ]);
    }).pipe(Effect.provide(fixture.layer));
  });
});
