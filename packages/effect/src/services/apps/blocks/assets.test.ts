import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { Context, Effect, Layer, Option, Ref } from "effect";
import { LinkTooLargeError } from "#errors/linkFetch";
import { LinkFetcher } from "#services/linkFetch/service";
import { S3Test, S3TestLayer } from "#testFixtures/s3";
import {
  IntegrationBlockAssetStore,
  IntegrationBlockAssetStoreLive,
  IntegrationBlockImageTransforms,
} from "./assets";

const pngOf = (width: number, height: number) => {
  const bytes = new Uint8Array(24);
  const view = new DataView(bytes.buffer);

  view.setUint32(16, width);
  view.setUint32(20, height);

  return bytes;
};

const IMAGES: { readonly [url: string]: { readonly bytes: Uint8Array; readonly type: string } } = {
  "https://cdn.example.com/ok.png": { bytes: pngOf(320, 200), type: "image/png" },
  "https://cdn.example.com/huge.png": { bytes: pngOf(20_000, 10), type: "image/png" },
  "https://cdn.example.com/vector.svg": { bytes: new Uint8Array(32), type: "image/svg+xml" },
};

interface CreatedUpload {
  readonly objectUrl: string;
  readonly uploadLocation: string | null;
  readonly locationId: string | null;
  readonly transformStatus: string | null;
}

class CreatedUploads extends Context.Tag("test/CreatedUploads")<
  CreatedUploads,
  Ref.Ref<ReadonlyArray<CreatedUpload>>
>() {}

class ScheduledTransforms extends Context.Tag("test/ScheduledTransforms")<
  ScheduledTransforms,
  Ref.Ref<ReadonlyArray<string>>
>() {}

const run = <A, E>(
  use: Effect.Effect<
    A,
    E,
    IntegrationBlockAssetStore | S3Test | CreatedUploads | ScheduledTransforms
  >,
) =>
  Effect.gen(function* () {
    const created = yield* Ref.make<ReadonlyArray<CreatedUpload>>([]);
    const scheduled = yield* Ref.make<ReadonlyArray<string>>([]);

    const transforms = Layer.succeed(IntegrationBlockImageTransforms, {
      schedule: (fileUploadId) => Ref.update(scheduled, (ids) => [...ids, fileUploadId]),
    });
    const prisma = Layer.succeed(PrismaService, {
      fileUpload: {
        findFirst: ({ where }: { readonly where: { readonly objectUrl: string } }) =>
          Effect.map(Ref.get(created), (rows) =>
            rows.some(({ objectUrl }) => objectUrl === where.objectUrl) ? { id: "existing" } : null,
          ),
        create: ({ data }: { readonly data: CreatedUpload }) =>
          Ref.update(created, (rows) => [...rows, data]).pipe(Effect.as({ id: "asset_new" })),
      },
    } as never);
    const fetcher = Layer.succeed(LinkFetcher, {
      fetchPage: () => Effect.die("unexpected"),
      fetchImage: (url: string) =>
        Option.match(Option.fromNullable(IMAGES[url]), {
          onNone: () =>
            Effect.fail(new LinkTooLargeError({ host: "cdn", limitBytes: 1, message: "big" })),
          onSome: ({ bytes, type }) => Effect.succeed({ bytes, contentType: type, finalUrl: url }),
        }),
    } as never);

    return yield* use.pipe(
      Effect.provide(
        Layer.provideMerge(
          IntegrationBlockAssetStoreLive,
          Layer.mergeAll(prisma, fetcher, S3TestLayer, transforms),
        ),
      ),
      Effect.provideService(CreatedUploads, created),
      Effect.provideService(ScheduledTransforms, scheduled),
    );
  });

const store = (url: string) =>
  Effect.flatMap(IntegrationBlockAssetStore, (assets) =>
    assets.store({ blockId: "block_1", organizationId: "org_1", ownerMemberId: "member_1", url }),
  );

describe("IntegrationBlockAssetStoreLive", () => {
  it.effect("uploads an accepted image once and reuses it on the next render", () =>
    run(
      Effect.gen(function* () {
        const s3 = yield* S3Test;

        expect(yield* store("https://cdn.example.com/ok.png")).toEqual(Option.some("asset_new"));
        expect(yield* store("https://cdn.example.com/ok.png")).toEqual(Option.some("existing"));
        expect((yield* s3.getUploadedFiles).map(({ key }) => key)).toEqual([
          expect.stringMatching(/^org_1\/integration-blocks\/block_1\/[0-9a-f]{64}$/u),
        ]);
        expect(yield* Ref.get(yield* CreatedUploads)).toEqual([
          expect.objectContaining({
            uploadLocation: "IntegrationBlock",
            locationId: "block_1",
            transformStatus: "Pending",
          }),
        ]);
        expect(yield* Ref.get(yield* ScheduledTransforms)).toEqual(["asset_new"]);
      }),
    ),
  );

  it.effect("drops oversized, unsupported and unreachable images", () =>
    run(
      Effect.gen(function* () {
        expect(yield* store("https://cdn.example.com/huge.png")).toEqual(Option.none());
        expect(yield* store("https://cdn.example.com/vector.svg")).toEqual(Option.none());
        expect(yield* store("https://cdn.example.com/missing.png")).toEqual(Option.none());
        expect(yield* Ref.get(yield* ScheduledTransforms)).toEqual([]);
      }),
    ),
  );
});
