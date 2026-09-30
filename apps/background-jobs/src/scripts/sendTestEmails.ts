import { FetchHttpClient, HttpClient, HttpClientResponse } from "@effect/platform";
import { BunRuntime } from "@effect/platform-bun";
import { Resend } from "@reintersect/effect/services";
import { renderEmail } from "@reintersect/emails";
import { EMAIL_PREVIEWS } from "@reintersect/emails/previews";
import { Array, Config, Console, Effect, Layer, Option, pipe, Schema } from "effect";
import { CALL_EMAIL_SENDER } from "#calls/display";

const USAGE =
  "Usage: pnpm --filter @reintersect/background-jobs email:test <address> [--asset-origin=<origin>] [--only=<name>]";

const ASSET_HINT =
  "Couldn't fetch the email images. Start the stack so the share app serves /email/, or pass --asset-origin=<origin>.";

const ASSET_ORIGIN_FLAG = "--asset-origin=";

const ONLY_FLAG = "--only=";

const SHARE_APP_DEFAULT_PORT = 5178;

const IMAGE_SOURCE = /<img\b[^>]*?\bsrc="([^"]+)"/gu;

const ArgumentsSchema = Schema.Tuple(
  [Schema.String.pipe(Schema.pattern(/^[^\s@]+@[^\s@]+\.[^\s@]+$/u))],
  Schema.String.pipe(Schema.pattern(/^(--asset-origin=https?:\/\/\S+|--only=\w+)$/u)),
);

const localShareOrigin = Config.integer("STACK_SHARED_PORT").pipe(
  Config.withDefault(SHARE_APP_DEFAULT_PORT),
  Config.map((port) => `http://127.0.0.1:${port}`),
);

const flagValue = (flags: ReadonlyArray<string>, flag: string) =>
  Option.map(
    Array.findFirst(flags, (candidate) => candidate.startsWith(flag)),
    (candidate) => candidate.slice(flag.length),
  );

interface InlineImagesOptions {
  readonly html: string;
  readonly origin: string;
}

const inlineImages = Effect.fn("emailTests.inlineImages")(function* ({
  html,
  origin,
}: InlineImagesOptions) {
  const client = yield* HttpClient.HttpClient;

  const sources = pipe(
    Array.fromIterable(html.matchAll(IMAGE_SOURCE)),
    Array.map(([, source]) => source),
    Array.filter((source) => source.startsWith(origin)),
    Array.dedupe,
  );
  const images = yield* Effect.forEach(
    sources,
    (source, index) =>
      client.get(source).pipe(
        Effect.flatMap(HttpClientResponse.filterStatusOk),
        Effect.flatMap((response) => response.arrayBuffer),
        Effect.map((bytes) => ({
          source,
          contentId: `email-image-${index}`,
          filename: source.slice(source.lastIndexOf("/") + 1),
          content: Buffer.from(bytes),
        })),
      ),
    { concurrency: 4 },
  );

  return {
    html: Array.reduce(images, html, (inlined, { source, contentId }) =>
      inlined.replaceAll(`src="${source}"`, `src="cid:${contentId}"`),
    ),
    attachments: Array.map(images, ({ contentId, filename, content }) => ({
      contentId,
      filename,
      content,
    })),
  };
});

interface SendTestEmailsOptions {
  readonly address: string;
  readonly assetOrigin: string;
  readonly only: Option.Option<string>;
}

const sendTestEmails = Effect.fn("emailTests.send")(function* ({
  address,
  assetOrigin,
  only,
}: SendTestEmailsOptions) {
  const resend = yield* Resend;

  const previews = Option.match(only, {
    onNone: () => EMAIL_PREVIEWS,
    onSome: (name) => Array.filter(EMAIL_PREVIEWS, (preview) => preview.name === name),
  });

  yield* Effect.forEach(
    previews,
    (preview) =>
      Effect.gen(function* () {
        const rendered = yield* Effect.promise(() => renderEmail(preview.render(assetOrigin)));
        const { html, attachments } = yield* inlineImages({
          html: rendered.html,
          origin: assetOrigin,
        });

        yield* resend.emails.send({
          from: CALL_EMAIL_SENDER,
          to: address,
          subject: `[Test] ${preview.subject}`,
          html,
          text: rendered.text,
          attachments,
        });
        yield* Console.log(`Sent ${preview.name} to ${address}.`);
      }),
    { discard: true },
  );
});

Schema.decodeUnknown(ArgumentsSchema)(process.argv.slice(2)).pipe(
  Effect.flatMap(([address, ...flags]) =>
    Effect.gen(function* () {
      const assetOrigin = yield* Option.match(flagValue(flags, ASSET_ORIGIN_FLAG), {
        onNone: () => localShareOrigin,
        onSome: Effect.succeed,
      });

      yield* sendTestEmails({ address, assetOrigin, only: flagValue(flags, ONLY_FLAG) });
    }),
  ),
  Effect.catchTag("ParseError", () => Console.log(USAGE)),
  Effect.tapErrorTag("RequestError", () => Console.error(ASSET_HINT)),
  Effect.tapErrorTag("ResponseError", () => Console.error(ASSET_HINT)),
  Effect.provide(Layer.mergeAll(Resend.Default, FetchHttpClient.layer)),
  BunRuntime.runMain,
);
