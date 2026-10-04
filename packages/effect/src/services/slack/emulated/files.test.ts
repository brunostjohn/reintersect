import { Buffer } from "node:buffer";
import { describe, expect, it } from "@effect/vitest";
import { Chunk, Effect, Exit, Option, Redacted, Stream } from "effect";
import { SlackApiError, SlackPlatformCause, SlackTokenInvalidError } from "#errors/slack";
import { Slack } from "#services/slack/index";
import {
  installSlackEmulatorBot,
  SlackEmulator,
  SlackEmulatorTestLayer,
} from "#testFixtures/slackEmulator";

const PLAN = new TextEncoder().encode("Ship the pricing page on Thursday.\n");

const MAX_BYTES = 1024;

const sharedPlan = Effect.gen(function* () {
  const emulator = yield* SlackEmulator;

  const { accessToken: token } = yield* installSlackEmulatorBot("ada");
  const upload = yield* emulator.upload({
    as: "ada",
    channel: emulator.channels.launch,
    name: "plan.txt",
    bytes: PLAN,
  });

  return { token, ...upload };
});

const collect = (body: Stream.Stream<Uint8Array, SlackApiError>) =>
  Stream.runCollect(body).pipe(
    Effect.map((chunks) => Buffer.concat(Chunk.toReadonlyArray(chunks)).toString("utf8")),
  );

describe("Slack files against the emulator", () => {
  it.live("reads a shared file's metadata and private download link", () =>
    Effect.gen(function* () {
      const slack = yield* Slack;
      const emulator = yield* SlackEmulator;

      const { token, fileId, ts } = yield* sharedPlan;
      const info = yield* slack.fileInfo({ token, fileId });
      const shared = Option.getOrThrow(yield* emulator.message(emulator.channels.launch, ts));

      expect(shared).toMatchObject({ subtype: Option.some("file_share"), fileIds: [fileId] });
      expect(info).toMatchObject({
        id: fileId,
        name: "plan.txt",
        mimetype: "text/plain",
        size: PLAN.byteLength,
        isExternal: false,
        mode: Option.some("hosted"),
      });
      expect(Option.getOrThrow(info.urlPrivateDownload)).toMatch(
        new RegExp(`^${emulator.url}/files-pri/${fileId}/plan\\.txt`),
      );
    }).pipe(Effect.provide(SlackEmulatorTestLayer)),
  );

  it.live("downloads the private file with the bot token", () =>
    Effect.gen(function* () {
      const slack = yield* Slack;

      const { token, fileId } = yield* sharedPlan;
      const info = yield* slack.fileInfo({ token, fileId });
      const file = yield* slack.downloadPrivateFile({
        token,
        url: Option.getOrThrow(info.urlPrivateDownload),
        maxBytes: MAX_BYTES,
      });

      expect(file.contentType).toMatch(/^text\/plain/);
      expect(yield* collect(file.body)).toBe("Ship the pricing page on Thursday.\n");
    }).pipe(Effect.scoped, Effect.provide(SlackEmulatorTestLayer)),
  );

  it.live("refuses the download for a token Slack does not know", () =>
    Effect.gen(function* () {
      const slack = yield* Slack;

      const { token, fileId } = yield* sharedPlan;
      const info = yield* slack.fileInfo({ token, fileId });
      const exit = yield* Effect.exit(
        slack.downloadPrivateFile({
          token: Redacted.make("xoxb-unknown"),
          url: Option.getOrThrow(info.urlPrivateDownload),
          maxBytes: MAX_BYTES,
        }),
      );

      expect(exit).toStrictEqual(
        Exit.fail(new SlackTokenInvalidError({ operation: "fileDownload", code: "invalid_auth" })),
      );
    }).pipe(Effect.scoped, Effect.provide(SlackEmulatorTestLayer)),
  );

  it.live("stops a download that grows past the size limit", () =>
    Effect.gen(function* () {
      const slack = yield* Slack;

      const { token, fileId } = yield* sharedPlan;
      const info = yield* slack.fileInfo({ token, fileId });
      const file = yield* slack.downloadPrivateFile({
        token,
        url: Option.getOrThrow(info.urlPrivateDownload),
        maxBytes: 8,
      });
      const failure = yield* Effect.flip(collect(file.body));

      expect(failure.operation).toBe("fileDownload");
      expect(failure.cause._tag).toBe("SlackRequestCause");
    }).pipe(Effect.scoped, Effect.provide(SlackEmulatorTestLayer)),
  );

  it.live("reports a file that does not exist", () =>
    Effect.gen(function* () {
      const slack = yield* Slack;

      const { token } = yield* sharedPlan;

      expect(yield* Effect.exit(slack.fileInfo({ token, fileId: "F0MISSING" }))).toStrictEqual(
        Exit.fail(
          new SlackApiError({
            operation: "filesInfo",
            cause: new SlackPlatformCause({ code: "file_not_found" }),
          }),
        ),
      );
    }).pipe(Effect.provide(SlackEmulatorTestLayer)),
  );

  it.live("answers an interaction through its response URL", () =>
    Effect.gen(function* () {
      const slack = yield* Slack;
      const emulator = yield* SlackEmulator;

      const blocks = [{ type: "section", text: { type: "mrkdwn", text: "Disconnected." } }];

      yield* slack.respond({
        responseUrl: emulator.responseUrl("interaction-1"),
        message: { text: "Disconnected.", blocks, replaceOriginal: true },
      });

      expect(yield* emulator.responses).toStrictEqual([
        {
          id: "interaction-1",
          body: {
            response_type: "ephemeral",
            replace_original: true,
            text: "Disconnected.",
            blocks,
          },
        },
      ]);
    }).pipe(Effect.provide(SlackEmulatorTestLayer)),
  );
});
