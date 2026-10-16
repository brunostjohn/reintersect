import type { DiscordInboundMessage } from "#connect/discord/event";
import { HttpClient, HttpClientResponse } from "@effect/platform";
import { BunFileSystem } from "@effect/platform-bun";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { DiscordConnect, DiscordMessageSchema, S3Service } from "@reintersect/effect/services";
import { BRUNO_MEMBER_ID, createAllDbsLayer, REINTERSECT_ORG_ID } from "@reintersect/zero/test";
import { Effect, Layer, Option, Ref, Schema } from "effect";
import { stageDiscordFiles } from "#connect/discord/files";

const CONNECTION_ID = "discord-files-connection";
const TEAM_ID = "discord-files-team";
const PEER_ID = "discord-files-peer";
const GUILD_ID = "123456789012345678";
const CHANNEL_ID = "223456789012345678";
const MESSAGE_ID = "323456789012345678";

const message = {
  wire: Schema.decodeUnknownSync(DiscordMessageSchema)({
    id: MESSAGE_ID,
    channel_id: CHANNEL_ID,
    type: 0,
    author: {
      id: "423456789012345678",
      username: "user",
      global_name: null,
      avatar: null,
      bot: false,
      system: false,
    },
    timestamp: new Date(0).toISOString(),
    attachments: [
      {
        id: "523456789012345678",
        filename: "clip.mp4",
        title: null,
        description: null,
        content_type: "video/mp4",
        size: 4,
        url: `https://cdn.discordapp.com/attachments/${CHANNEL_ID}/523456789012345678/clip.mp4`,
        proxy_url: null,
        width: null,
        height: null,
        flags: 0,
      },
    ],
  }),
  member: Option.none(),
  createdAt: new Date(0),
} satisfies DiscordInboundMessage;

describe("stageDiscordFiles", () => {
  it.effect("links videos without transfer and uploads images as bytes", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const downloadCount = yield* Ref.make(0);
      const uploadCount = yield* Ref.make(0);

      yield* db.team.create({
        data: {
          id: TEAM_ID,
          name: "Launch",
          emoji: "🚀",
          slug: TEAM_ID,
          orgId: REINTERSECT_ORG_ID,
        },
      });
      yield* db.teamConnection.create({
        data: { id: CONNECTION_ID, status: "active", hostPeerId: PEER_ID },
      });
      const targetPeer = yield* db.teamConnectionPeer.create({
        data: {
          id: PEER_ID,
          connectionId: CONNECTION_ID,
          kind: "reintersect",
          role: "host",
          status: "active",
          teamId: TEAM_ID,
          organizationId: REINTERSECT_ORG_ID,
          displayName: "Reintersect",
        },
      });

      const http = HttpClient.make((request) =>
        Ref.update(downloadCount, (count) => count + 1).pipe(
          Effect.as(
            HttpClientResponse.fromWeb(
              request,
              new Response(new Uint8Array([1, 2, 3, 4]), { status: 200 }),
            ),
          ),
        ),
      );
      const s3 = {
        uploadFile: ({ file }: { file: unknown }) =>
          Effect.gen(function* () {
            const bytes = yield* Schema.decodeUnknown(Schema.Uint8ArrayFromSelf)(file);
            expect(Array.from(bytes)).toEqual([1, 2, 3, 4]);
          }).pipe(Effect.zipRight(Ref.update(uploadCount, (count) => count + 1))),
      } as never;

      const staged = yield* stageDiscordFiles({
        message,
        guildId: GUILD_ID,
        targetPeer,
        createdByMemberId: BRUNO_MEMBER_ID,
      }).pipe(
        Effect.provideService(HttpClient.HttpClient, http),
        Effect.provideService(DiscordConnect, {
          cdnBaseUrl: "https://cdn.discordapp.com",
          message: () => Effect.dieMessage("Unexpected CDN refresh"),
        } as never),
        Effect.provideService(S3Service, s3),
      );
      const rows = yield* db.fileUpload.findMany({ where: { fileName: "clip.mp4" } });

      expect(staged).toMatchObject([
        {
          fileUploadId: Option.none(),
          node: {
            type: "paragraph",
            content: [
              {
                type: "text",
                text: "clip.mp4",
                marks: [
                  {
                    type: "link",
                    attrs: {
                      href: `https://discord.com/channels/${GUILD_ID}/${CHANNEL_ID}/${MESSAGE_ID}`,
                    },
                  },
                ],
              },
            ],
          },
        },
      ]);
      expect(yield* Ref.get(downloadCount)).toBe(0);
      expect(yield* Ref.get(uploadCount)).toBe(0);
      expect(rows).toEqual([]);

      const image = {
        ...message,
        wire: {
          ...message.wire,
          attachments: message.wire.attachments.map((attachment) => ({
            ...attachment,
            filename: "photo.png",
            contentType: Option.some("image/png"),
          })),
        },
      };
      const images = yield* stageDiscordFiles({
        message: image,
        guildId: GUILD_ID,
        targetPeer,
        createdByMemberId: BRUNO_MEMBER_ID,
      }).pipe(
        Effect.provideService(HttpClient.HttpClient, http),
        Effect.provideService(DiscordConnect, {
          cdnBaseUrl: "https://cdn.discordapp.com",
          message: () => Effect.dieMessage("Unexpected CDN refresh"),
        } as never),
        Effect.provideService(S3Service, s3),
      );

      expect(images[0]?.fileUploadId).toMatchObject({ _tag: "Some" });
      expect(yield* Ref.get(downloadCount)).toBe(1);
      expect(yield* Ref.get(uploadCount)).toBe(1);
    }).pipe(Effect.provide(Layer.mergeAll(BunFileSystem.layer, createAllDbsLayer({ seed: true })))),
  );
});
