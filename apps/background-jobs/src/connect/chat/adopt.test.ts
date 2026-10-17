import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { BRUNO_MEMBER_ID, createAllDbsLayer, REINTERSECT_ORG_ID } from "@reintersect/zero/test";
import { Array, Effect } from "effect";
import { adoptImportedActorsForChatPeer } from "#connect/chat/adopt";

const CONNECTION_ID = "adopt-connection";
const HOST_PEER_ID = "adopt-host";
const SLACK_PEER_ID = "adopt-slack";
const HOST_TEAM_ID = "adopt-team";
const IMPORT_ID = "adopt-import";

interface ImportedPerson {
  readonly slackUserId: string;
  readonly slackTeamId: string | null;
  readonly displayName: string;
}

const seed = (people: ReadonlyArray<ImportedPerson>) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    yield* db.team.create({
      data: {
        id: HOST_TEAM_ID,
        name: "Launch",
        emoji: "🚀",
        slug: HOST_TEAM_ID,
        orgId: REINTERSECT_ORG_ID,
        head: { create: { createdAt: new Date() } },
      },
    });
    yield* db.teamConnection.create({
      data: {
        id: CONNECTION_ID,
        status: "active",
        hostPeerId: HOST_PEER_ID,
        createdByMemberId: BRUNO_MEMBER_ID,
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
          teamId: HOST_TEAM_ID,
          organizationId: REINTERSECT_ORG_ID,
          displayName: "Reintersect",
        },
        {
          id: SLACK_PEER_ID,
          connectionId: CONNECTION_ID,
          kind: "slack",
          role: "peer",
          status: "active",
          chatChannelId: "C1",
          chatChannelName: "ext-launch",
          displayName: "Partner Co",
        },
      ],
    });
    yield* db.chatImport.create({
      data: {
        id: IMPORT_ID,
        organizationId: REINTERSECT_ORG_ID,
        provider: "slack",
        source: "export",
        status: "completed",
      },
    });

    return yield* Effect.forEach(people, ({ slackUserId, slackTeamId, displayName }) =>
      Effect.gen(function* () {
        const actor = yield* db.actor.create({
          data: { kind: "imported", displayName, avatarUrl: `https://avatars/${slackUserId}` },
        });

        yield* db.chatImportPerson.create({
          data: {
            importId: IMPORT_ID,
            sourceUserId: slackUserId,
            sourceWorkspaceId: slackTeamId,
            displayName,
            actorId: actor.id,
          },
        });

        return [slackUserId, actor.id] as const;
      }),
    ).pipe(Effect.map((entries) => new Map(entries)));
  });

const DISCORD_PEER_ID = "adopt-discord";

interface DiscordImportedPerson {
  readonly importId: string;
  readonly userId: string;
  readonly displayName: string;
}

const seedDiscord = (people: ReadonlyArray<DiscordImportedPerson>) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    yield* seed([]);
    yield* db.teamConnectionPeer.create({
      data: {
        id: DISCORD_PEER_ID,
        connectionId: CONNECTION_ID,
        kind: "discord",
        role: "peer",
        status: "active",
        chatChannelId: "1100",
        chatChannelName: "launch",
        displayName: "Acme Guild",
      },
    });
    yield* db.chatImport.createMany({
      data: [
        {
          id: "adopt-discord-import",
          organizationId: REINTERSECT_ORG_ID,
          provider: "discord",
          source: "oauth",
          status: "completed",
          sourceWorkspaceId: "G1",
        },
        {
          id: "adopt-other-guild",
          organizationId: REINTERSECT_ORG_ID,
          provider: "discord",
          source: "export",
          status: "completed",
          sourceWorkspaceId: "G2",
        },
      ],
    });

    return yield* Effect.forEach(people, ({ importId, userId, displayName }) =>
      Effect.gen(function* () {
        const actor = yield* db.actor.create({ data: { kind: "imported", displayName } });

        yield* db.chatImportPerson.create({
          data: { importId, sourceUserId: userId, displayName, actorId: actor.id },
        });

        return [displayName, actor.id] as const;
      }),
    ).pipe(Effect.map((entries) => new Map(entries)));
  });

const loadActors = (ids: ReadonlyArray<string>) =>
  Effect.flatMap(PrismaService, (db) =>
    db.actor.findMany({
      where: { id: { in: [...ids] } },
      select: {
        id: true,
        kind: true,
        displayName: true,
        avatarUrl: true,
        sourcePeerId: true,
        externalUserId: true,
        externalWorkspaceName: true,
      },
    }),
  );

describe("adoptImportedActorsForChatPeer", () => {
  it.effect("converts imported people from the peer's Slack team into its external actors", () =>
    Effect.gen(function* () {
      const actorIds = yield* seed([
        { slackUserId: "U9", slackTeamId: "TPARTNER", displayName: "Lin" },
        { slackUserId: "U1", slackTeamId: "THOME", displayName: "Ada" },
        { slackUserId: "U2", slackTeamId: null, displayName: "Grace" },
      ]);

      const adopted = yield* adoptImportedActorsForChatPeer({
        peerId: SLACK_PEER_ID,
        provider: "slack",
        sourceWorkspaceId: "TPARTNER",
      });
      const actors = new Map(
        Array.map(yield* loadActors([...actorIds.values()]), (actor) => [actor.id, actor]),
      );

      expect(adopted).toBe(1);
      expect(actors.get(actorIds.get("U9") ?? "")).toStrictEqual({
        id: actorIds.get("U9"),
        kind: "external",
        displayName: "Lin",
        avatarUrl: "https://avatars/U9",
        sourcePeerId: SLACK_PEER_ID,
        externalUserId: "U9",
        externalWorkspaceName: "Partner Co",
      });
      expect(actors.get(actorIds.get("U1") ?? "")?.kind).toBe("imported");
      expect(actors.get(actorIds.get("U2") ?? "")?.kind).toBe("imported");

      expect(
        yield* adoptImportedActorsForChatPeer({
          peerId: SLACK_PEER_ID,
          provider: "slack",
          sourceWorkspaceId: "TPARTNER",
        }),
      ).toBe(0);
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("keeps the imported actor when the peer already has an actor for that user", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const actorIds = yield* seed([
        { slackUserId: "U9", slackTeamId: "TPARTNER", displayName: "Lin" },
      ]);

      yield* db.actor.create({
        data: {
          kind: "external",
          sourcePeerId: SLACK_PEER_ID,
          externalUserId: "U9",
          displayName: "Lin (live)",
        },
      });

      const adopted = yield* adoptImportedActorsForChatPeer({
        peerId: SLACK_PEER_ID,
        provider: "slack",
        sourceWorkspaceId: "TPARTNER",
      });
      const [imported] = yield* loadActors([actorIds.get("U9") ?? ""]);

      expect(adopted).toBe(0);
      expect(imported?.kind).toBe("imported");
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("converts people from an earlier import of the same Discord server", () =>
    Effect.gen(function* () {
      const actorIds = yield* seedDiscord([
        { importId: "adopt-discord-import", userId: "501", displayName: "Lin" },
        { importId: "adopt-other-guild", userId: "502", displayName: "Ada" },
      ]);

      const adopted = yield* adoptImportedActorsForChatPeer({
        peerId: DISCORD_PEER_ID,
        provider: "discord",
        sourceWorkspaceId: "G1",
      });
      const actors = new Map(
        Array.map(yield* loadActors([...actorIds.values()]), (actor) => [actor.id, actor]),
      );

      expect(adopted).toBe(1);
      expect(actors.get(actorIds.get("Lin") ?? "")).toMatchObject({
        kind: "external",
        sourcePeerId: DISCORD_PEER_ID,
        externalUserId: "501",
        externalWorkspaceName: "Acme Guild",
      });
      expect(actors.get(actorIds.get("Ada") ?? "")?.kind).toBe("imported");
      expect(
        yield* adoptImportedActorsForChatPeer({
          peerId: DISCORD_PEER_ID,
          provider: "discord",
          sourceWorkspaceId: "G1",
        }),
      ).toBe(0);
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("does nothing for a peer that is not a live Slack peer", () =>
    Effect.gen(function* () {
      const actorIds = yield* seed([
        { slackUserId: "U9", slackTeamId: "TPARTNER", displayName: "Lin" },
      ]);

      const adopted = yield* adoptImportedActorsForChatPeer({
        peerId: HOST_PEER_ID,
        provider: "slack",
        sourceWorkspaceId: "TPARTNER",
      });
      const [imported] = yield* loadActors([actorIds.get("U9") ?? ""]);

      expect(adopted).toBe(0);
      expect(imported?.kind).toBe("imported");
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );
});
