import type { SlackFileInfo, SlackPrivateFile } from "@reintersect/effect/services";
import { BunFileSystem } from "@effect/platform-bun";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { SlackApiError, SlackPlatformCause, SlackRequestCause } from "@reintersect/effect/errors";
import { Slack } from "@reintersect/effect/services";
import { makeSlackStub, S3TestLayer } from "@reintersect/effect/test";
import { BRUNO_MEMBER_ID, createAllDbsLayer, REINTERSECT_ORG_ID } from "@reintersect/zero/test";
import {
  Array,
  Effect,
  Fiber,
  Layer,
  Option,
  Redacted,
  Stream,
  TestClock,
  TestServices,
} from "effect";
import { fileLine, stagedLine } from "#connect/chat/standInInbound";
import { stageFiles } from "#connect/slack/files";
import { SLACK_CONNECT_FILE_MAX_BYTES, SLACK_CONNECT_FILE_TIMEOUT } from "#connect/slack/types";

const CONNECTION_ID = "files-connection";
const HOST_PEER_ID = "files-host";
const HOST_TEAM_ID = "files-team";
const FILE_URL = "https://files.slack.com/files-pri/T1-F1/download/plan.pdf";
const MESSAGE_URL = "https://acme.slack.com/archives/C123/p1790000000000100";

const fileInfo = (size: number, overrides: Partial<SlackFileInfo> = {}): SlackFileInfo => ({
  id: "F1",
  name: "plan.pdf",
  mimetype: "application/pdf",
  size,
  urlPrivateDownload: Option.some(FILE_URL),
  isExternal: false,
  mode: Option.none(),
  ...overrides,
});

const download = (body: SlackPrivateFile["body"]): SlackPrivateFile => ({
  contentType: "application/pdf",
  contentLength: Option.none(),
  body,
});

const line = (text: string, href = Option.some(MESSAGE_URL)) => stagedLine(fileLine(text, href));

const unavailableLine = line("plan.pdf couldn't be copied. Open it in Slack.");

const uncopyableLine = line("plan.pdf is a file Reintersect can't copy. Open it in Slack.");

const unnamedLine = line("A file Reintersect can't copy. Open it in Slack.");

const platformFailure = (code: string) =>
  Effect.fail(
    new SlackApiError({ operation: "filesInfo", cause: new SlackPlatformCause({ code }) }),
  );

const layerWith = (overrides: Parameters<typeof makeSlackStub>[0]) =>
  Layer.mergeAll(
    Layer.succeed(Slack, Slack.make(makeSlackStub(overrides))),
    S3TestLayer,
    BunFileSystem.layer,
  ).pipe(Layer.provideMerge(createAllDbsLayer({ seed: true })));

interface StageOptions {
  readonly fileIds?: ReadonlyArray<string>;
  readonly messageUrl?: Option.Option<string>;
  readonly createdByMemberId?: string | null;
}

const stageWith = ({
  fileIds = ["F1"],
  messageUrl = Option.some(MESSAGE_URL),
  createdByMemberId = BRUNO_MEMBER_ID,
}: StageOptions = {}) =>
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
      data: { id: CONNECTION_ID, status: "active", hostPeerId: HOST_PEER_ID },
    });

    const targetPeer = yield* db.teamConnectionPeer.create({
      data: {
        id: HOST_PEER_ID,
        connectionId: CONNECTION_ID,
        kind: "reintersect",
        role: "host",
        status: "active",
        teamId: HOST_TEAM_ID,
        organizationId: REINTERSECT_ORG_ID,
        displayName: "Reintersect",
      },
    });

    return yield* stageFiles({
      slack: {
        channelId: "C123",
        installation: {
          id: "files-installation",
          botUserId: "UBOT",
          externalWorkspaceName: "Acme",
        },
        token: Redacted.make("xoxb-test"),
      },
      fileIds,
      messageUrl,
      targetPeer,
      createdByMemberId,
    });
  });

const stage = stageWith();

const stagePastTimeout = Effect.gen(function* () {
  const fiber = yield* Effect.fork(stage);

  yield* TestClock.adjust(SLACK_CONNECT_FILE_TIMEOUT).pipe(
    Effect.zipRight(TestServices.provideLive(Effect.sleep("20 millis"))),
    Effect.zipRight(Fiber.poll(fiber)),
    Effect.repeat({ until: (polled) => Option.isSome(polled), times: 250 }),
  );

  return yield* Fiber.join(fiber);
});

const uploads = Effect.flatMap(PrismaService, (db) =>
  db.fileUpload.findMany({
    where: { fileName: "plan.pdf" },
    select: { status: true, fileSize: true },
  }),
);

describe("stageFiles", () => {
  it.effect("copies a Slack file into the circle's workspace", () =>
    Effect.gen(function* () {
      const staged = yield* stage;
      const rows = yield* uploads;

      expect(Array.map(staged, ({ fileUploadId }) => Option.isSome(fileUploadId))).toEqual([true]);
      expect(Array.map(staged, ({ node }) => node)).toMatchObject([
        { type: "file", attrs: { title: "plan.pdf", size: 4 } },
      ]);
      expect(rows).toEqual([{ status: "Pending", fileSize: 4 }]);
    }).pipe(
      Effect.provide(
        layerWith({
          fileInfo: () => Effect.succeed(fileInfo(4)),
          downloadPrivateFile: () =>
            Effect.succeed(download(Stream.make(new Uint8Array([1, 2, 3, 4])))),
        }),
      ),
    ),
  );

  it.effect("links a file over the size cap instead of failing the message", () =>
    Effect.gen(function* () {
      const staged = yield* stage;
      const rows = yield* uploads;

      expect(staged).toEqual([line("plan.pdf is too large to copy. Open it in Slack.")]);
      expect(rows).toEqual([]);
    }).pipe(
      Effect.provide(
        layerWith({ fileInfo: () => Effect.succeed(fileInfo(SLACK_CONNECT_FILE_MAX_BYTES + 1)) }),
      ),
    ),
  );

  it.effect("links a file whose transfer times out instead of failing the message", () =>
    Effect.gen(function* () {
      const staged = yield* stagePastTimeout;
      const rows = yield* uploads;

      expect(staged).toEqual([unavailableLine]);
      expect(rows).toEqual([]);
    }).pipe(
      Effect.provide(
        layerWith({
          fileInfo: () => Effect.succeed(fileInfo(4)),
          downloadPrivateFile: () => Effect.succeed(download(Stream.never)),
        }),
      ),
    ),
  );

  it.effect("links a file whose download breaks off instead of failing the message", () =>
    Effect.gen(function* () {
      const staged = yield* stage;

      expect(staged).toEqual([unavailableLine]);
    }).pipe(
      Effect.provide(
        layerWith({
          fileInfo: () => Effect.succeed(fileInfo(4)),
          downloadPrivateFile: () =>
            Effect.succeed(
              download(
                Stream.fail(
                  new SlackApiError({
                    operation: "fileDownload",
                    cause: new SlackRequestCause({ message: "The Slack file stream failed." }),
                  }),
                ),
              ),
            ),
        }),
      ),
    ),
  );

  it.effect("names a file shared from outside Slack instead of dropping it", () =>
    Effect.gen(function* () {
      expect(yield* stage).toEqual([uncopyableLine]);
      expect(yield* uploads).toEqual([]);
    }).pipe(
      Effect.provide(
        layerWith({ fileInfo: () => Effect.succeed(fileInfo(4, { isExternal: true })) }),
      ),
    ),
  );

  it.effect("names a canvas or a list, which Slack gives no download for", () =>
    Effect.gen(function* () {
      expect(yield* stage).toEqual([uncopyableLine]);
    }).pipe(
      Effect.provide(
        layerWith({
          fileInfo: () =>
            Effect.succeed(
              fileInfo(4, { urlPrivateDownload: Option.none(), mode: Option.some("quip") }),
            ),
        }),
      ),
    ),
  );

  it.effect("leaves a line without a name for a file the workspace's plan hides", () =>
    Effect.gen(function* () {
      expect(yield* stage).toEqual([unnamedLine]);
    }).pipe(
      Effect.provide(
        layerWith({
          fileInfo: () =>
            Effect.succeed(
              fileInfo(0, {
                name: "",
                urlPrivateDownload: Option.none(),
                mode: Option.some("hidden_by_limit"),
              }),
            ),
        }),
      ),
    ),
  );

  it.effect("leaves a line for a file Slack refuses to describe", () =>
    Effect.gen(function* () {
      expect(yield* stage).toEqual([unnamedLine]);
    }).pipe(Effect.provide(layerWith({ fileInfo: () => platformFailure("file_not_found") }))),
  );

  it.effect("leaves nothing for a file that was deleted in Slack", () =>
    Effect.gen(function* () {
      expect(yield* stage).toEqual([]);
    }).pipe(
      Effect.provide(
        layerWith({
          fileInfo: () => Effect.succeed(fileInfo(4, { mode: Option.some("tombstone") })),
        }),
      ),
    ),
  );

  it.effect("leaves nothing when Slack reports the file as deleted", () =>
    Effect.gen(function* () {
      expect(yield* stage).toEqual([]);
    }).pipe(Effect.provide(layerWith({ fileInfo: () => platformFailure("file_deleted") }))),
  );

  it.effect("says how many files were left behind when nobody in the circle can own them", () =>
    Effect.gen(function* () {
      const staged = yield* stageWith({ fileIds: ["F1", "F2"], createdByMemberId: null });

      expect(staged).toEqual([line("2 files couldn't be copied. Open it in Slack.")]);
      expect(yield* uploads).toEqual([]);
    }).pipe(Effect.provide(layerWith({ fileInfo: () => Effect.succeed(fileInfo(4)) }))),
  );

  it.effect("writes the line without a link when the message has no address", () =>
    Effect.gen(function* () {
      const staged = yield* stageWith({ messageUrl: Option.none() });

      expect(staged).toEqual([
        line("plan.pdf is a file Reintersect can't copy. Open it in Slack.", Option.none()),
      ]);
    }).pipe(
      Effect.provide(
        layerWith({ fileInfo: () => Effect.succeed(fileInfo(4, { isExternal: true })) }),
      ),
    ),
  );
});
