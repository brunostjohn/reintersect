import { describe, expect, it } from "@effect/vitest";
import { PrismaService, SANDBOX_ORG_ID } from "@reintersect/database";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Effect, HashMap } from "effect";
import { EXTERNAL_EMAIL_ACTOR_SELECT, externalActorEmails } from "./externalEmails";

const DANA_MEMBER_ID = "externalemailsdanamember";

const seedExternals = Effect.gen(function* () {
  const db = yield* PrismaService;

  yield* db.user.create({
    data: {
      id: "externalemailsdanauser",
      name: "Dana Lee",
      email: " Dana@Rocicorp.Example ",
      emailVerified: true,
    },
  });
  yield* db.member.create({
    data: {
      id: DANA_MEMBER_ID,
      organizationId: SANDBOX_ORG_ID,
      userId: "externalemailsdanauser",
      role: "member",
    },
  });
  yield* db.teamConnection.create({
    data: {
      id: "externalemailsconnection",
      status: "active",
      peers: {
        create: [
          {
            id: "externalemailsreintersect",
            kind: "reintersect",
            role: "peer",
            status: "active",
            displayName: "Rocicorp",
          },
          {
            id: "externalemailsslack",
            kind: "slack",
            role: "peer",
            status: "active",
            slackChannelId: "C123",
            displayName: "#launch",
          },
        ],
      },
    },
  });
  yield* db.actor.createMany({
    data: [
      {
        id: "dana-at-host",
        kind: "external",
        sourcePeerId: "externalemailsreintersect",
        externalUserId: DANA_MEMBER_ID,
        displayName: "Dana Lee",
      },
      {
        id: "gone-at-host",
        kind: "external",
        sourcePeerId: "externalemailsreintersect",
        externalUserId: "externalemailsgonemember",
        displayName: "Gone",
      },
      {
        id: "lee-in-slack",
        kind: "external",
        sourcePeerId: "externalemailsslack",
        externalUserId: "U1",
        displayName: "Lee",
      },
      {
        id: "quiet-in-slack",
        kind: "external",
        sourcePeerId: "externalemailsslack",
        externalUserId: "U2",
        displayName: "Quiet",
      },
    ],
  });

  yield* db.actorPrivate.createMany({
    data: [
      { actorId: "lee-in-slack", externalEmail: "Lee@Rocicorp.Example" },
      { actorId: "quiet-in-slack", externalEmail: null },
    ],
  });

  return yield* db.actor.findMany({
    where: { sourcePeer: { connectionId: "externalemailsconnection" } },
    orderBy: { id: "asc" },
    select: EXTERNAL_EMAIL_ACTOR_SELECT,
  });
});

describe("externalActorEmails", () => {
  it.effect(
    "reads a connected member's own email and a Slack person's stored email, and nothing else",
    () =>
      Effect.gen(function* () {
        const actors = yield* seedExternals;

        const emails = yield* externalActorEmails(actors);

        expect(Object.fromEntries(HashMap.toEntries(emails))).toStrictEqual({
          "dana-at-host": "dana@rocicorp.example",
          "lee-in-slack": "lee@rocicorp.example",
        });
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );
});
