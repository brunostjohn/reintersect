import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  FABIA_MEMBER_ID,
  FABIA_USER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
  SANDBOX_ORG_ID,
} from "@reintersect/database";
import { Array, Effect } from "effect";
import { createAllDbsLayer, runZQL } from "#__test__/index";
import { isUnconnectedCircle } from "#helpers/index";
import { orgQueries } from "#queries/orgs";

const FABIA_CTX = { memberId: FABIA_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: FABIA_USER_ID };

interface SeedCircleOptions {
  readonly visibility: "public" | "private";
  readonly external?: boolean;
}

const seedCircle = Effect.fn("test.seedCircle")(function* ({
  visibility,
  external = false,
}: SeedCircleOptions) {
  const db = yield* PrismaService;
  const id = createId();
  const createdAt = new Date();

  yield* db.team.create({
    data: {
      id,
      name: "Everyone",
      emoji: "🌍",
      slug: `everyone-${id}`,
      orgId: REINTERSECT_ORG_ID,
      visibility,
      external,
      createdAt,
      head: { create: { createdAt } },
    },
  });

  return id;
});

const pointAutoShareAt = Effect.fn("test.pointAutoShareAt")(function* (teamId: string) {
  const db = yield* PrismaService;

  yield* db.organization.update({
    where: { id: REINTERSECT_ORG_ID },
    data: { agentChatAutoShareTeamId: teamId },
  });
});

const autoShare = (ctx: typeof FABIA_CTX) =>
  runZQL(orgQueries.agentChatAutoShare.fn({ args: undefined, ctx }));

const autoShareCircles = (ctx: typeof FABIA_CTX) =>
  runZQL(orgQueries.agentChatAutoShareCircles.fn({ args: undefined, ctx }));

const connect = Effect.fn("test.connect")(function* (teamId: string) {
  const db = yield* PrismaService;

  yield* db.teamConnectionPeer.create({
    data: {
      connection: { create: { status: "active", secret: { create: { linkNonce: createId() } } } },
      kind: "reintersect",
      role: "host",
      status: "active",
      team: { connect: { id: teamId } },
      displayName: "Acme",
    },
  });
});

describe("orgs.agentChatAutoShare", () => {
  it.effect(
    "gives any member the chosen circle and the circles an admin can pick",
    Effect.fn(
      function* () {
        const publicId = yield* seedCircle({ visibility: "public" });
        const privateId = yield* seedCircle({ visibility: "private" });
        const externalId = yield* seedCircle({ visibility: "public", external: true });
        const connectedId = yield* seedCircle({ visibility: "public" });

        yield* connect(connectedId);
        yield* pointAutoShareAt(publicId);

        const settings = yield* autoShare(FABIA_CTX);
        const circles = yield* autoShareCircles(FABIA_CTX);
        const candidateIds = Array.map(circles, ({ id }) => id);
        const pickableIds = Array.map(Array.filter(circles, isUnconnectedCircle), ({ id }) => id);

        expect(settings?.agentChatAutoShareTeamId).toBe(publicId);
        expect(settings).not.toHaveProperty("agentChatAutoShareTeam");
        expect(candidateIds).not.toContain(privateId);
        expect(candidateIds).not.toContain(externalId);
        expect(pickableIds).toContain(publicId);
        expect(pickableIds).not.toContain(connectedId);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
    { timeout: 30_000 },
  );

  it.effect(
    "hides a chosen circle that has since gone private",
    Effect.fn(
      function* () {
        const privateId = yield* seedCircle({ visibility: "private" });

        yield* pointAutoShareAt(privateId);

        const settings = yield* autoShare(FABIA_CTX);
        const circles = yield* autoShareCircles(FABIA_CTX);

        expect(settings?.agentChatAutoShareTeamId).toBe(privateId);
        expect(Array.map(circles, ({ id }) => id)).not.toContain(privateId);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
    { timeout: 30_000 },
  );

  it.effect(
    "returns nothing for another workspace",
    Effect.fn(
      function* () {
        const ctx = { ...FABIA_CTX, orgId: SANDBOX_ORG_ID };

        expect(yield* autoShare(ctx)).toBeUndefined();
        expect(yield* autoShareCircles(ctx)).toStrictEqual([]);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
    { timeout: 30_000 },
  );
});
