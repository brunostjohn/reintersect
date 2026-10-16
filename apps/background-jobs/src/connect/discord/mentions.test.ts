import type { ConnectDelivery } from "@reintersect/database/generatedClient";
import type { DiscordEmulatorDispatch } from "@reintersect/effect/test/discordEmulator";
import type { JSONContent } from "@tiptap/core";
import { HttpClient, HttpClientResponse } from "@effect/platform";
import { BunFileSystem } from "@effect/platform-bun";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { LinkFetcher } from "@reintersect/effect/services";
import { ingestChatEvent } from "@reintersect/effect/services/connect";
import { S3TestLayer } from "@reintersect/effect/test";
import {
  DISCORD_EMULATOR_CONNECT_APP,
  DiscordEmulator,
  DiscordEmulatorTestLayer,
} from "@reintersect/effect/test/discordEmulator";
import {
  documentNode,
  paragraphNode,
  personMentionNode,
  textNode,
} from "@reintersect/tiptap/isomorphic";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Array, Effect, Layer, Option, Ref, Schema } from "effect";
import { CircleTimelineWriter } from "#circleTimeline/writer";
import { DiscordApplier } from "#connect/discord/applier";
import { DiscordOriginApplier } from "#connect/discord/applyDiscord";
import { routeDiscordDispatch } from "#connect/discord/gateway/route";
import {
  createSourcePost,
  DISCORD_PEER_ID,
  DiscordEncryptionTestLayer,
  deliverToDiscord,
  discordReplicaFor,
  HOST_PEER_ID,
  INSTALLATION_ID,
  setupDiscordConnection,
} from "#connect/discord/testFixtures";
import { ApplyOutcome } from "#connect/types";
import { BackgroundJobsTestLayer } from "#testFixtures/backgroundJobs";

const SELF = {
  botUserId: DISCORD_EMULATOR_CONNECT_APP.clientId,
  applicationId: DISCORD_EMULATOR_CONNECT_APP.clientId,
};

const ChannelPointer = Schema.Struct({ channel_id: Schema.String });

const CdnLayer = Layer.succeed(
  HttpClient.HttpClient,
  HttpClient.make((request) =>
    Effect.succeed(HttpClientResponse.fromWeb(request, new Response(null, { status: 404 }))),
  ),
);

const MentionsTestLayer = Layer.mergeAll(
  DiscordApplier.DefaultWithoutDependencies,
  DiscordOriginApplier.DefaultWithoutDependencies,
).pipe(
  Layer.provideMerge(CircleTimelineWriter.DefaultWithoutDependencies),
  Layer.provideMerge(
    Layer.mergeAll(
      BackgroundJobsTestLayer,
      S3TestLayer,
      BunFileSystem.layer,
      LinkFetcher.Default.pipe(Layer.provideMerge(CdnLayer)),
      DiscordEmulatorTestLayer,
      DiscordEncryptionTestLayer,
    ),
  ),
  Layer.provideMerge(createAllDbsLayer({ seed: true })),
);

interface RosterRowOptions {
  readonly externalUserId: string;
  readonly displayName: string;
  readonly state?: "present" | "left";
}

const onRoster = ({ externalUserId, displayName, state = "present" }: RosterRowOptions) =>
  Effect.flatMap(PrismaService, (db) =>
    db.connectChannelMember.create({
      data: { peerId: DISCORD_PEER_ID, externalUserId, displayName, state },
      select: { id: true },
    }),
  );

const pickedFromRoster = (person: RosterRowOptions) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    const member = yield* onRoster(person);
    const actor = yield* db.actor.create({
      data: {
        kind: "external",
        sourcePeerId: DISCORD_PEER_ID,
        externalUserId: person.externalUserId,
        displayName: person.displayName,
        externalWorkspaceName: "Acme",
      },
      select: { id: true },
    });

    yield* db.connectChannelMember.update({
      where: { id: member.id },
      data: { actorId: actor.id },
    });

    return actor.id;
  });

const applyInbound = (delivery: ConnectDelivery) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;
    const applier = yield* DiscordOriginApplier;

    const sourcePeer = yield* db.teamConnectionPeer.findUniqueOrThrow({
      where: { id: DISCORD_PEER_ID },
    });
    const targetPeer = yield* db.teamConnectionPeer.findUniqueOrThrow({
      where: { id: HOST_PEER_ID },
    });

    return yield* applier.apply({ delivery, sourcePeer, targetPeer });
  });

const deliverInbound = (dispatches: ReadonlyArray<DiscordEmulatorDispatch>) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;
    const emulator = yield* DiscordEmulator;

    return yield* Effect.forEach(dispatches, (dispatch, index) =>
      Effect.gen(function* () {
        const channelId = Option.map(
          Schema.decodeUnknownOption(ChannelPointer)(dispatch.data),
          ({ channel_id }) => channel_id,
        );
        const channel = yield* Effect.transposeMapOption(channelId, emulator.channel).pipe(
          Effect.map(Option.flatten),
        );
        const routed = routeDiscordDispatch({
          dispatch: { t: dispatch.type, s: index + 1, d: dispatch.data },
          self: SELF,
          channel: Option.map(channel, ({ id, guildId, type, name, parentId, flags }) => ({
            id,
            guildId,
            type,
            name: Option.some(name),
            parentId,
            flags,
            overwrites: [],
          })),
        });

        return yield* Effect.forEach(routed, (event) =>
          Effect.gen(function* () {
            yield* ingestChatEvent({
              provider: "discord",
              installationIds: [INSTALLATION_ID],
              eventId: event.eventId,
              channelId: Option.some(event.channelId),
              route: Option.some(event.route),
              payload: event.payload,
              revokeReason: Option.none(),
            });

            const deliveries = yield* db.connectDelivery.findMany({
              where: { externalEventId: event.eventId, targetPeerId: HOST_PEER_ID },
              orderBy: { id: "asc" },
            });

            return yield* Effect.forEach(deliveries, applyInbound);
          }),
        );
      }),
    ).pipe(Effect.map((outcomes) => Array.flatten(Array.flatten(outcomes))));
  });

const mentionsIn = (document: JSONContent): ReadonlyArray<JSONContent> => [
  ...(document.type === "mention" ? [document] : []),
  ...Array.flatMap(document.content ?? [], mentionsIn),
];

describe("Mentions between the host circle and Discord", () => {
  it.effect(
    "pings a roster person on Discord and mirrors their reply's mentions back as people",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const emulator = yield* DiscordEmulator;

        const { channel, people } = yield* setupDiscordConnection("launch");
        const dispatches = yield* Ref.make<ReadonlyArray<DiscordEmulatorDispatch>>([]);

        yield* emulator.attachGateway({
          url: "wss://gateway.discord.test",
          dispatch: (dispatch) => Ref.update(dispatches, Array.append(dispatch)),
        });

        const graceActorId = yield* pickedFromRoster({
          externalUserId: people.grace.id,
          displayName: "Grace Hopper",
        });

        yield* onRoster({ externalUserId: people.linus.id, displayName: "Linus" });
        yield* onRoster({ externalUserId: people.ada.id, displayName: "Ada", state: "left" });

        const source = yield* createSourcePost({
          text: "",
          content: documentNode([
            paragraphNode([
              textNode("Can you check this, "),
              personMentionNode(graceActorId, "Grace Hopper"),
              textNode("? Not @everyone, just you."),
            ]),
          ]),
        });
        const outcome = yield* deliverToDiscord(source.postId, "insert");
        const { replica } = yield* discordReplicaFor(source.postId);
        const posted = Option.getOrThrow(
          yield* emulator.message(channel.id, replica.chatMessageId ?? ""),
        );

        yield* Ref.set(dispatches, []);
        yield* emulator.post({
          as: people.grace.id,
          channelId: channel.id,
          content: `Looks right. <@${people.linus.id}> can you sign off? cc <@${people.ada.id}> @everyone`,
          replyToId: posted.id,
        });

        const inbound = yield* deliverInbound(yield* Ref.get(dispatches));
        const reply = yield* db.teamMessageBoardPostComment.findFirstOrThrow({
          where: { postId: source.postId },
          select: { content: true },
        });
        const linusActor = yield* db.actor.findUniqueOrThrow({
          where: {
            sourcePeerId_externalUserId: {
              sourcePeerId: DISCORD_PEER_ID,
              externalUserId: people.linus.id,
            },
          },
          select: { id: true },
        });
        const linusOnRoster = yield* db.connectChannelMember.findUniqueOrThrow({
          where: {
            peerId_externalUserId: { peerId: DISCORD_PEER_ID, externalUserId: people.linus.id },
          },
          select: { actorId: true },
        });

        expect(outcome).toEqual(ApplyOutcome.delivered());
        expect(posted.content).toContain(`Can you check this, <@${people.grace.id}>?`);
        expect(posted.content).toContain("@​everyone");
        expect(posted.allowedMentions).toEqual(
          Option.some({ parse: [], users: [people.grace.id], roles: [] }),
        );
        expect(inbound).toEqual([ApplyOutcome.delivered()]);
        expect(Array.map(mentionsIn(reply.content), ({ attrs }) => attrs)).toEqual([
          expect.objectContaining({ itemType: "person", id: linusActor.id, text: "Linus" }),
        ]);
        expect(linusOnRoster.actorId).toBe(linusActor.id);
        expect(JSON.stringify(reply.content)).toContain('{"text":"@Ada","type":"text"}');
        expect(JSON.stringify(reply.content)).toContain("@everyone");
      }).pipe(Effect.provide(MentionsTestLayer)),
  );
});
