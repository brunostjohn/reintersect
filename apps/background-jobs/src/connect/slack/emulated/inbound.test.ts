import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { teamHead, teamHeadSelect } from "@reintersect/database/turnState";
import { S3Test } from "@reintersect/effect/test";
import {
  SLACK_EMULATOR_CONNECT_APP,
  SlackEmulator,
  sharedSlackFile,
} from "@reintersect/effect/test/slackEmulator";
import { Array, Effect, Option } from "effect";
import { BackgroundJobsTest } from "#testFixtures/backgroundJobs";
import {
  connectEmulatedChannel,
  drainConnect,
  EMULATED_FLOW_TIMEOUT,
  EmulatedConnectLayer,
  HOST_TEAM_ID,
  ingestSlackEvent,
  postFromSlack,
} from "./fixtures";
import { deliveryStates, hostPosts } from "./host";

const BOT = SLACK_EMULATOR_CONNECT_APP.botUserId;

const PNG = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13]);

const reactionsOn = (ts: string) =>
  Effect.flatMap(SlackEmulator, (emulator) =>
    Effect.map(emulator.message(emulator.channels.launch, ts), (message) =>
      Option.match(message, { onNone: () => [], onSome: ({ reactions }) => reactions }),
    ),
  );

describe("Slack messages from the emulator into the host circle", () => {
  it.live(
    "opens a conversation for a Slack message and marks the anchor with eyes",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const emulator = yield* SlackEmulator;

        yield* connectEmulatedChannel;

        const ts = yield* postFromSlack({
          as: "ada",
          text: "Can we ship the pricing page on Thursday?",
        });

        yield* drainConnect;

        const [post] = yield* hostPosts;
        const author = yield* db.actor.findFirstOrThrow({
          where: { externalUserId: emulator.people.ada.id },
          select: { kind: true, displayName: true, private: { select: { externalEmail: true } } },
        });

        expect(JSON.stringify(post?.content)).toContain(
          "Can we ship the pricing page on Thursday?",
        );
        expect(post?.author).toMatchObject({
          kind: "external",
          externalUserId: emulator.people.ada.id,
        });
        expect(author).toMatchObject({
          kind: "external",
          private: { externalEmail: "ada@acme.test" },
        });
        expect(yield* reactionsOn(ts)).toStrictEqual([{ name: "eyes", users: [BOT] }]);
        expect(yield* deliveryStates).toMatchObject([{ state: "delivered" }]);
      }).pipe(Effect.provide(EmulatedConnectLayer)),
    EMULATED_FLOW_TIMEOUT,
  );

  it.live(
    "groups a burst of Slack messages into one conversation with one eyes",
    () =>
      Effect.gen(function* () {
        const jobs = yield* BackgroundJobsTest;

        yield* connectEmulatedChannel;

        const anchor = yield* postFromSlack({ as: "ada", text: "The pricing page is ready." });
        const second = yield* postFromSlack({ as: "ada", text: "Copy is final." });
        const third = yield* postFromSlack({ as: "ada", text: "Screenshots are in the drive." });

        yield* drainConnect;

        const posts = yield* hostPosts;
        const titleJobs = Array.filter(
          yield* jobs.getScheduledJobs,
          ({ jobId }) => jobId === "connect-slack-title",
        );

        expect(posts).toHaveLength(1);
        expect(
          Array.map(posts[0]?.comments ?? [], ({ content }) => JSON.stringify(content)),
        ).toEqual([
          expect.stringContaining("Copy is final."),
          expect.stringContaining("Screenshots"),
        ]);
        expect(yield* reactionsOn(anchor)).toStrictEqual([{ name: "eyes", users: [BOT] }]);
        expect(yield* reactionsOn(second)).toStrictEqual([]);
        expect(yield* reactionsOn(third)).toStrictEqual([]);
        expect(titleJobs.length).toBeGreaterThan(0);
        expect(Array.map(yield* deliveryStates, ({ state }) => state)).toEqual([
          "delivered",
          "delivered",
          "delivered",
        ]);
      }).pipe(Effect.provide(EmulatedConnectLayer)),
    EMULATED_FLOW_TIMEOUT,
  );

  it.live(
    "copies a file shared in Slack into the conversation",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const s3 = yield* S3Test;
        const emulator = yield* SlackEmulator;

        yield* connectEmulatedChannel;

        const upload = yield* emulator.upload({
          as: "ada",
          channel: emulator.channels.launch,
          name: "pricing.png",
          bytes: PNG,
        });
        const event = yield* emulator.lastEvent(sharedSlackFile(upload.fileId));

        yield* ingestSlackEvent({
          event,
          op: "insert",
          objectKind: "post",
          sourceRowId: upload.ts,
          sourceRootId: upload.ts,
        });
        yield* drainConnect;

        const [post] = yield* hostPosts;
        const stored = yield* db.fileUpload.findFirstOrThrow({
          where: { fileName: "pricing.png" },
        });
        const uploaded = yield* s3.getUploadedFiles;

        expect(stored).toMatchObject({
          mimeType: "image/png",
          fileSize: PNG.byteLength,
          status: "Uploaded",
          uploadLocation: "Post",
          locationId: post?.id,
        });
        expect(JSON.stringify(post?.content)).toContain(stored.id);
        expect(uploaded).toMatchObject([
          { bucket: "aphrodite", contentLength: PNG.byteLength, contentType: "image/png" },
        ]);
        expect(
          teamHead(
            yield* db.team.findUniqueOrThrow({
              where: { id: HOST_TEAM_ID },
              select: teamHeadSelect,
            }),
          ).postCount,
        ).toBe(1);
      }).pipe(Effect.provide(EmulatedConnectLayer)),
    EMULATED_FLOW_TIMEOUT,
  );
});
