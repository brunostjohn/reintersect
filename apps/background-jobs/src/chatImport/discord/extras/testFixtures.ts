import type { ZipFixtureEntry } from "@reintersect/chat-import/testing";
import type { TransformTarget } from "#exports/transformImage";
import { HttpClient, HttpClientResponse } from "@effect/platform";
import { buildZip } from "@reintersect/chat-import/testing";
import { Discord, DiscordTransport, S3Service } from "@reintersect/effect/services";
import { S3TestLayer } from "@reintersect/effect/test";
import { Array, ConfigProvider, Context, Effect, Layer, Option, Record, Ref, Stream } from "effect";
import { ImageTransformScheduler } from "#services/imageTransformScheduling";

export const DISCORD_CDN = "https://cdn.discordapp.com";

export const CONFIGURED_CDN = "https://cdn.discord-fake.test";

export const GIF_BYTES: ReadonlyArray<number> = [71, 73, 70, 56, 57, 97];

export const PNG_BYTES: ReadonlyArray<number> = [0x89, 0x50, 0x4e, 0x47];

export interface FakeImage {
  readonly status?: number;
  readonly contentType?: string;
  readonly contentLength?: number;
  readonly bytes?: ReadonlyArray<number>;
}

export class RequestedUrls extends Context.Tag("test/DiscordRequestedUrls")<
  RequestedUrls,
  Ref.Ref<ReadonlyArray<string>>
>() {}

export class ScheduledTransforms extends Context.Tag("test/DiscordScheduledTransforms")<
  ScheduledTransforms,
  Ref.Ref<ReadonlyArray<TransformTarget>>
>() {}

const imageResponse = (image: Option.Option<FakeImage>) =>
  Option.match(image, {
    onNone: () => new Response(null, { status: 404 }),
    onSome: ({ status = 200, contentType = "image/png", contentLength, bytes = PNG_BYTES }) =>
      new Response(new Uint8Array(bytes), {
        status,
        headers: {
          "content-type": contentType,
          ...Option.match(Option.fromNullable(contentLength), {
            onNone: () => ({}),
            onSome: (length) => ({ "content-length": String(length) }),
          }),
        },
      }),
  });

const DiscordTestLayer = Discord.DefaultWithoutDependencies.pipe(
  Layer.provide(
    Layer.succeed(
      DiscordTransport,
      DiscordTransport.make({
        makeRequest: () => Promise.reject(new Error("Unexpected Discord API request")),
      }),
    ),
  ),
  Layer.provide(
    Layer.setConfigProvider(
      ConfigProvider.fromMap(new Map([["DISCORD_CDN_BASE_URL", CONFIGURED_CDN]])),
    ),
  ),
);

export const fakeDiscordImages = (images: Record.ReadonlyRecord<string, FakeImage>) =>
  Layer.mergeAll(
    Layer.effect(
      HttpClient.HttpClient,
      Effect.map(RequestedUrls, (requested) =>
        HttpClient.make((request) =>
          Ref.update(requested, Array.append(request.url)).pipe(
            Effect.as(
              HttpClientResponse.fromWeb(request, imageResponse(Record.get(images, request.url))),
            ),
          ),
        ),
      ),
    ),
    DiscordTestLayer,
  ).pipe(Layer.provideMerge(Layer.effect(RequestedUrls, Ref.make<ReadonlyArray<string>>([]))));

export const TransformsTestLayer = Layer.effect(
  ImageTransformScheduler,
  Effect.map(ScheduledTransforms, (scheduled) => ({
    scheduleTransform: (target: TransformTarget) => Ref.update(scheduled, Array.append(target)),
  })),
).pipe(
  Layer.provideMerge(
    Layer.effect(ScheduledTransforms, Ref.make<ReadonlyArray<TransformTarget>>([])),
  ),
);

interface ArchiveObjectStoreOptions {
  readonly objectKey: string;
  readonly entries: ReadonlyArray<ZipFixtureEntry>;
}

export const archiveObjectStore = ({ objectKey, entries }: ArchiveObjectStoreOptions) =>
  Layer.effect(
    S3Service,
    Effect.gen(function* () {
      const s3 = yield* S3Service;

      const zip = yield* buildZip({ entries });

      return S3Service.make({
        ...s3,
        streamObject: ({ key }) => Stream.make(key === objectKey ? zip : new Uint8Array()),
      });
    }),
  ).pipe(Layer.provideMerge(S3TestLayer));
