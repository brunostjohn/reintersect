import type { AppEnv, Hono } from "@emulators/core";
import type { SlackStore } from "@emulators/slack";
import type {
  SlackEmulatorEditOptions,
  SlackEmulatorMessageOptions,
  SlackEmulatorPersonName,
  SlackEmulatorPostOptions,
  SlackEmulatorReactOptions,
  SlackEmulatorUpload,
  SlackEmulatorUploadOptions,
} from "#testFixtures/slackEmulator/types";
import { Array, Effect, Schema } from "effect";
import { slackEmulatorPersonToken } from "#testFixtures/slackEmulator/seed";

const WebResponse = Schema.Struct({
  ok: Schema.Boolean,
  error: Schema.optional(Schema.String),
  ts: Schema.optional(Schema.String),
  file_id: Schema.optional(Schema.String),
  upload_url: Schema.optional(Schema.String),
});

interface CallOptions {
  readonly as: SlackEmulatorPersonName;
  readonly method: string;
  readonly params: Readonly<Record<string, unknown>>;
}

export interface SlackActionsOptions {
  readonly app: Hono<AppEnv>;
  readonly slack: SlackStore;
}

const present =
  <A>(label: string) =>
  (value: A | undefined) =>
    Effect.fromNullable(value).pipe(
      Effect.orDieWith(() => new Error(`The Slack emulator returned no ${label}`)),
    );

export const makeSlackActions = ({ app, slack }: SlackActionsOptions) => {
  const call = ({ as, method, params }: CallOptions) =>
    Effect.promise(() =>
      app
        .request(`/api/${method}`, {
          method: "POST",
          headers: {
            authorization: `Bearer ${slackEmulatorPersonToken(as)}`,
            "content-type": "application/json",
          },
          body: JSON.stringify(params),
        })
        .then((response) => response.json()),
    ).pipe(
      Effect.flatMap(Schema.decodeUnknown(WebResponse)),
      Effect.orDie,
      Effect.filterOrElse(
        ({ ok }) => ok,
        ({ error }) => Effect.dieMessage(`Slack ${method} failed: ${error ?? "unknown"}`),
      ),
    );

  const sharedTs = (fileId: string) =>
    Array.findFirst(slack.messages.all(), ({ files }) =>
      Array.some(files ?? [], ({ file_id }) => file_id === fileId),
    ).pipe(
      Effect.map(({ ts }) => ts),
      Effect.orDieWith(() => new Error(`The Slack emulator did not share ${fileId}`)),
    );

  const upload = Effect.fn("slackEmulator.upload")(function* ({
    as,
    channel,
    name,
    bytes,
    threadTs,
  }: SlackEmulatorUploadOptions) {
    const session = yield* call({
      as,
      method: "files.getUploadURLExternal",
      params: { filename: name, length: bytes.byteLength },
    });
    const fileId = yield* present<string>("file id")(session.file_id);
    const uploadUrl = yield* present<string>("upload URL")(session.upload_url);

    yield* Effect.promise(() =>
      app.request(uploadUrl, {
        method: "POST",
        headers: { "content-type": "application/octet-stream" },
        body: bytes,
      }),
    );
    yield* call({
      as,
      method: "files.completeUploadExternal",
      params: { files: [{ id: fileId, title: name }], channel_id: channel, thread_ts: threadTs },
    });

    return { fileId, ts: yield* sharedTs(fileId) } satisfies SlackEmulatorUpload;
  });

  return {
    post: ({ as, channel, text, threadTs }: SlackEmulatorPostOptions) =>
      call({ as, method: "chat.postMessage", params: { channel, text, thread_ts: threadTs } }).pipe(
        Effect.flatMap(({ ts }) => present<string>("ts")(ts)),
      ),
    edit: ({ as, channel, ts, text }: SlackEmulatorEditOptions) =>
      Effect.asVoid(call({ as, method: "chat.update", params: { channel, ts, text } })),
    remove: ({ as, channel, ts }: SlackEmulatorMessageOptions) =>
      Effect.asVoid(call({ as, method: "chat.delete", params: { channel, ts } })),
    react: ({ as, channel, ts, name }: SlackEmulatorReactOptions) =>
      Effect.asVoid(
        call({ as, method: "reactions.add", params: { channel, timestamp: ts, name } }),
      ),
    unreact: ({ as, channel, ts, name }: SlackEmulatorReactOptions) =>
      Effect.asVoid(
        call({ as, method: "reactions.remove", params: { channel, timestamp: ts, name } }),
      ),
    upload,
  };
};
