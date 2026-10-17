import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  FABIA_USER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
  SANDBOX_ORG_ID,
} from "@reintersect/database";
import { Effect, Exit } from "effect";
import { createAllDbsLayer, runMutator } from "#__test__/index";
import { InvalidArgumentException, NotAllowedException } from "#effect/errors";
import { orgClientMutators } from "#mutations/index";

const BRUNO_CTX = { memberId: BRUNO_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: BRUNO_USER_ID };
const FABIA_CTX = { memberId: FABIA_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: FABIA_USER_ID };

interface SeedCircleOptions {
  readonly orgId?: string;
  readonly visibility: "public" | "private";
  readonly external?: boolean;
  readonly connected?: boolean;
}

const seedCircle = Effect.fn("test.seedCircle")(function* ({
  orgId = REINTERSECT_ORG_ID,
  visibility,
  external = false,
  connected = false,
}: SeedCircleOptions) {
  const db = yield* PrismaService;
  const id = createId();

  yield* db.team.create({
    data: {
      head: { create: { createdAt: new Date() } },
      id,
      name: "Everyone",
      emoji: "🌍",
      slug: `everyone-${id}`,
      orgId,
      visibility,
      external,
    },
  });
  yield* db.teamConnectionPeer
    .create({
      data: {
        connection: {
          create: { status: "active", secret: { create: { linkNonce: createId() } } },
        },
        kind: "reintersect",
        role: "host",
        status: "active",
        team: { connect: { id } },
        displayName: "Acme",
      },
    })
    .pipe(Effect.when(() => connected));

  return id;
});

const autoShareTeamId = Effect.fn("test.autoShareTeamId")(function* () {
  const db = yield* PrismaService;

  const organization = yield* db.organization.findUniqueOrThrow({
    where: { id: REINTERSECT_ORG_ID },
    select: { agentChatAutoShareTeamId: true },
  });

  return organization.agentChatAutoShareTeamId;
});

const invalidCircle = new InvalidArgumentException({
  message: "Agent chats can only be shared with a public circle.",
  argumentName: "teamId",
});

const layer = () => createAllDbsLayer({ seed: true });

describe("[zero.client] org.setAgentChatAutoShare", () => {
  it.effect(
    "lets an admin pick a public circle and turn sharing off again",
    Effect.fn(function* () {
      const teamId = yield* seedCircle({ visibility: "public" });

      yield* runMutator(orgClientMutators.setAgentChatAutoShare, {
        args: { teamId },
        ctx: BRUNO_CTX,
      });

      expect(yield* autoShareTeamId()).toBe(teamId);

      yield* runMutator(orgClientMutators.setAgentChatAutoShare, {
        args: { teamId: null },
        ctx: BRUNO_CTX,
      });

      expect(yield* autoShareTeamId()).toBeNull();
    }, Effect.provide(layer())),
    { timeout: 30_000 },
  );

  it.effect(
    "rejects members who are not admins",
    Effect.fn(function* () {
      const teamId = yield* seedCircle({ visibility: "public" });

      const result = yield* runMutator(orgClientMutators.setAgentChatAutoShare, {
        args: { teamId },
        ctx: FABIA_CTX,
      }).pipe(Effect.exit);

      expect(result).toStrictEqual(
        Exit.fail(
          new NotAllowedException({
            message: "Only workspace admins and owners can change agent chat sharing.",
          }),
        ),
      );
      expect(yield* autoShareTeamId()).toBeNull();
    }, Effect.provide(layer())),
    { timeout: 30_000 },
  );

  it.effect(
    "rejects private, Slack-connected, connected, and other-workspace circles",
    Effect.fn(function* () {
      const candidates = [
        yield* seedCircle({ visibility: "private" }),
        yield* seedCircle({ visibility: "public", external: true }),
        yield* seedCircle({ visibility: "public", connected: true }),
        yield* seedCircle({ visibility: "public", orgId: SANDBOX_ORG_ID }),
        createId(),
      ];

      const results = yield* Effect.forEach(candidates, (teamId) =>
        runMutator(orgClientMutators.setAgentChatAutoShare, {
          args: { teamId },
          ctx: BRUNO_CTX,
        }).pipe(Effect.exit),
      );

      expect(results).toStrictEqual(candidates.map(() => Exit.fail(invalidCircle)));
      expect(yield* autoShareTeamId()).toBeNull();
    }, Effect.provide(layer())),
    { timeout: 30_000 },
  );
});
