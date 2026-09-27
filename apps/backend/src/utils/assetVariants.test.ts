import type { FileUpload } from "@reintersect/database";
import { describe, expect, it } from "@effect/vitest";
import { LADDER_REVISION } from "@reintersect/effect/imageVariants";
import { Effect, Either, Option } from "effect";
import {
  requestedVariantSelector,
  resolveAttachmentVariant,
  resolveBannerVariant,
  resolveFaviconVariant,
  resolveLinkImageVariant,
  type VariantSelector,
} from "#utils/assetVariants";

const ORG_ID = "org-one";
const FILE_UPLOAD_ID = "file-one";
const OBJECT_KEY = "uploads/org-one/photo.png";
const BANNER_KEY = "banners/team-one/cover.png";
const LINK_IMAGE_KEY = "web/pages/page-one/0123456789abcdef";
const FAVICON_KEY = "web/favicons/icon-one/0123456789abcdef";
const STAMPED_AT = new Date("2026-09-24T00:00:00.000Z");
const VARIANT_PREFIX = `${ORG_ID}/variants/${FILE_UPLOAD_ID}`;

type AttachmentRow = Parameters<typeof resolveAttachmentVariant>[0]["fileUpload"];

const completedRow: AttachmentRow = {
  id: FILE_UPLOAD_ID,
  bucket: "apollo",
  objectUrl: OBJECT_KEY,
  fileName: "photo.png",
  mimeType: "image/png",
  renderedPageCount: 0,
  width: 2000,
  imageAnimated: false,
  transformStatus: "Completed",
  transformRevision: LADDER_REVISION,
};

const selectorOf = (width: number, format: VariantSelector["format"], page?: number) =>
  Option.some({ width, format, page });

const PDF_ROW = { fileName: "report.pdf", mimeType: "application/pdf", renderedPageCount: 4 };

type RowOverrides = Partial<
  Pick<
    FileUpload,
    | "fileName"
    | "imageAnimated"
    | "mimeType"
    | "renderedPageCount"
    | "transformRevision"
    | "transformStatus"
  >
>;

const resolveRow = (selector: Option.Option<VariantSelector>, overrides: RowOverrides = {}) =>
  resolveAttachmentVariant({
    fileUpload: { ...completedRow, ...overrides },
    orgId: ORG_ID,
    selector,
  });

const resolveCompleted = (selector: Option.Option<VariantSelector>, overrides?: RowOverrides) =>
  Either.getOrThrow(resolveRow(selector, overrides));

const resolveVideo = (selector: Option.Option<VariantSelector>, overrides?: RowOverrides) =>
  resolveRow(selector, { mimeType: "video/mp4", ...overrides });

describe("requestedVariantSelector", () => {
  it.effect("reads no variant request when neither w nor f is present", () =>
    Effect.gen(function* () {
      expect(yield* requestedVariantSelector(undefined)).toStrictEqual(Option.none());
      expect(yield* requestedVariantSelector("redirect=false")).toStrictEqual(Option.none());
    }),
  );

  it.effect("decodes any positive integer width alongside other params", () =>
    Effect.gen(function* () {
      expect(yield* requestedVariantSelector("w=640&f=webp&redirect=false")).toStrictEqual(
        Option.some({ width: 640, format: "webp" }),
      );
      expect(yield* requestedVariantSelector("w=99999&f=avif")).toStrictEqual(
        Option.some({ width: 99_999, format: "avif" }),
      );
    }),
  );

  it.effect("decodes an optional non-negative page index", () =>
    Effect.gen(function* () {
      expect(yield* requestedVariantSelector("w=1536&f=jpeg&p=3")).toStrictEqual(
        Option.some({ width: 1536, format: "jpeg", page: 3 }),
      );
      expect(yield* requestedVariantSelector("w=320&f=webp&p=0")).toStrictEqual(
        Option.some({ width: 320, format: "webp", page: 0 }),
      );
    }),
  );

  it.effect("rejects negative, fractional and non-numeric pages as not found", () =>
    Effect.gen(function* () {
      const rejected = yield* Effect.forEach(
        ["w=320&f=webp&p=-1", "w=320&f=webp&p=1.5", "w=320&f=webp&p=two", "p=2"],
        (query) => requestedVariantSelector(query).pipe(Effect.flip),
      );

      expect(rejected.map(({ _tag }) => _tag)).toEqual(Array(4).fill("NotFoundError"));
    }),
  );

  it.effect("rejects partial, non-integer, non-positive and unknown selectors as not found", () =>
    Effect.gen(function* () {
      const rejected = yield* Effect.forEach(
        ["w=768", "f=webp", "w=12.5&f=webp", "w=0&f=webp", "w=-320&f=webp", "w=abc&f=webp"],
        (query) => requestedVariantSelector(query).pipe(Effect.flip),
      );
      const unknownFormat = yield* requestedVariantSelector("w=768&f=gif").pipe(Effect.flip);

      expect(rejected.map(({ _tag }) => _tag)).toEqual(Array(6).fill("NotFoundError"));
      expect(unknownFormat._tag).toBe("NotFoundError");
    }),
  );
});

describe("resolveAttachmentVariant", () => {
  it("clamps a completed row to the best rendered rung in aphrodite", () => {
    expect(resolveCompleted(selectorOf(640, "webp"))).toStrictEqual({
      key: `${VARIANT_PREFIX}/w320.webp`,
      bucket: "aphrodite",
      original: false,
      pending: false,
    });
    expect(resolveCompleted(selectorOf(99_999, "avif")).key).toBe(`${VARIANT_PREFIX}/w2000.avif`);
    expect(resolveCompleted(selectorOf(640, "jpeg")).key).toBe(`${VARIANT_PREFIX}/w1536.jpeg`);
  });

  it("serves animated webp for an animated row whatever format was asked", () => {
    expect(resolveCompleted(selectorOf(1024, "avif"), { imageAnimated: true }).key).toBe(
      `${VARIANT_PREFIX}/w768.webp`,
    );
  });

  it("serves the original without a selector", () => {
    expect(resolveCompleted(Option.none())).toStrictEqual({
      key: OBJECT_KEY,
      bucket: "apollo",
      original: true,
      pending: false,
    });
  });

  it("marks the original pending while the transform has not completed", () => {
    const pending = resolveCompleted(selectorOf(768, "webp"), { transformStatus: "Pending" });
    const failed = resolveCompleted(selectorOf(768, "webp"), { transformStatus: "Failed" });
    const untouched = resolveCompleted(selectorOf(768, "webp"), { transformStatus: null });

    expect(pending).toStrictEqual({
      key: OBJECT_KEY,
      bucket: "apollo",
      original: true,
      pending: true,
    });
    expect(failed.pending).toBe(true);
    expect(untouched.pending).toBe(true);
  });

  it("treats a row completed under an older ladder revision as pending", () => {
    expect(resolveCompleted(selectorOf(768, "webp"), { transformRevision: 0 })).toStrictEqual({
      key: OBJECT_KEY,
      bucket: "apollo",
      original: true,
      pending: true,
    });
  });

  it("serves a settled original for skipped rows and non-transformable files", () => {
    const skipped = resolveCompleted(selectorOf(768, "webp"), { transformStatus: "Skipped" });
    const svg = resolveCompleted(selectorOf(768, "webp"), { mimeType: "image/svg+xml" });
    const archive = resolveCompleted(selectorOf(768, "webp"), {
      fileName: "archive.zip",
      mimeType: "application/zip",
    });

    expect(skipped).toStrictEqual({
      key: OBJECT_KEY,
      bucket: "apollo",
      original: true,
      pending: false,
    });
    expect(svg).toStrictEqual(skipped);
    expect(archive).toStrictEqual(skipped);
  });

  it("resolves a completed PDF to its rendered rung", () => {
    expect(
      resolveCompleted(selectorOf(320, "webp"), { mimeType: "application/pdf" }),
    ).toStrictEqual({
      key: `${VARIANT_PREFIX}/w320.webp`,
      bucket: "aphrodite",
      original: false,
      pending: false,
    });
  });
});

describe("resolveAttachmentVariant pages", () => {
  it("keys a rendered later page under its page segment", () => {
    expect(resolveCompleted(selectorOf(1536, "jpeg", 2), PDF_ROW)).toStrictEqual({
      key: `${VARIANT_PREFIX}/p2/w1536.jpeg`,
      bucket: "aphrodite",
      original: false,
      pending: false,
    });
    expect(resolveCompleted(selectorOf(320, "webp", 3), PDF_ROW).key).toBe(
      `${VARIANT_PREFIX}/p3/w320.webp`,
    );
  });

  it("falls back to the page rung nearest the requested width for another format", () => {
    expect(resolveCompleted(selectorOf(2560, "avif", 1), PDF_ROW).key).toBe(
      `${VARIANT_PREFIX}/p1/w1536.jpeg`,
    );
    expect(resolveCompleted(selectorOf(100, "avif", 1), PDF_ROW).key).toBe(
      `${VARIANT_PREFIX}/p1/w320.webp`,
    );
  });

  it("serves the first page from the attachment ladder", () => {
    expect(resolveCompleted(selectorOf(1536, "jpeg", 0), PDF_ROW).key).toBe(
      `${VARIANT_PREFIX}/w1536.jpeg`,
    );
  });

  it("marks a page beyond the rendered count pending", () => {
    expect(resolveCompleted(selectorOf(1536, "jpeg", 4), PDF_ROW)).toStrictEqual({
      key: OBJECT_KEY,
      bucket: "apollo",
      original: true,
      pending: true,
    });
    expect(
      resolveCompleted(selectorOf(1536, "jpeg", 1), { ...PDF_ROW, renderedPageCount: 0 }).pending,
    ).toBe(true);
  });

  it("resolves an iWork page whatever MIME type the browser reported", () => {
    expect(
      resolveCompleted(selectorOf(320, "webp", 1), {
        fileName: "Plan.pages",
        mimeType: "",
        renderedPageCount: 2,
      }).key,
    ).toBe(`${VARIANT_PREFIX}/p1/w320.webp`);
  });
});

describe("resolveAttachmentVariant for videos", () => {
  it("serves the poster rung once the ladder is completed", () => {
    expect(resolveVideo(selectorOf(640, "webp"))).toStrictEqual(
      Either.right({
        key: `${VARIANT_PREFIX}/w320.webp`,
        bucket: "aphrodite",
        original: false,
        pending: false,
      }),
    );
  });

  it("never serves a video original", () => {
    const unselected = resolveVideo(Option.none());
    const pending = resolveVideo(selectorOf(768, "webp"), { transformStatus: "Pending" });
    const skipped = resolveVideo(selectorOf(768, "webp"), { transformStatus: "Skipped" });
    const stale = resolveVideo(selectorOf(768, "webp"), { transformRevision: 0 });

    expect(
      [unselected, pending, skipped, stale].map((resolved) =>
        Either.getLeft(resolved).pipe(Option.map(({ _tag }) => _tag)),
      ),
    ).toStrictEqual(Array(4).fill(Option.some("NotFoundError")));
  });
});

describe("resolveBannerVariant", () => {
  it("clamps a stamped banner to its ladder beside the original", () => {
    expect(
      resolveBannerVariant({
        imageKey: BANNER_KEY,
        imageTransformedAt: new Date("2026-09-24T00:00:00.000Z"),
        selector: selectorOf(1600, "avif"),
      }),
    ).toStrictEqual({
      key: `${BANNER_KEY}__v/w1024.avif`,
      bucket: "aphrodite",
      original: false,
      pending: false,
    });
  });

  it("serves the pending original while the banner is unstamped", () => {
    expect(
      resolveBannerVariant({
        imageKey: BANNER_KEY,
        imageTransformedAt: null,
        selector: selectorOf(1024, "webp"),
      }),
    ).toStrictEqual({ key: BANNER_KEY, bucket: "aphrodite", original: true, pending: true });
  });
});

describe("resolveLinkImageVariant", () => {
  const resolveLink = (
    selector: Option.Option<VariantSelector>,
    imageWidth: number | null = 1200,
  ) =>
    resolveLinkImageVariant({
      imageKey: LINK_IMAGE_KEY,
      imageWidth,
      imageTransformedAt: STAMPED_AT,
      selector,
    });

  it("clamps a stamped page image to the best rung at or below the request", () => {
    expect(resolveLink(selectorOf(1024, "avif"))).toStrictEqual({
      key: `${LINK_IMAGE_KEY}__v/w768.avif`,
      bucket: "aphrodite",
      original: false,
      pending: false,
    });
    expect(resolveLink(selectorOf(99_999, "webp")).key).toBe(`${LINK_IMAGE_KEY}__v/w1200.webp`);
    expect(resolveLink(selectorOf(100, "webp")).key).toBe(`${LINK_IMAGE_KEY}__v/w320.webp`);
  });

  it("caps a narrow source ladder at the source width", () => {
    expect(resolveLink(selectorOf(320, "webp"), 240).key).toBe(`${LINK_IMAGE_KEY}__v/w240.webp`);
  });

  it("serves the pending original until the ladder is stamped", () => {
    expect(
      resolveLinkImageVariant({
        imageKey: LINK_IMAGE_KEY,
        imageWidth: 1200,
        imageTransformedAt: null,
        selector: selectorOf(768, "webp"),
      }),
    ).toStrictEqual({ key: LINK_IMAGE_KEY, bucket: "aphrodite", original: true, pending: true });
  });

  it("serves a settled original without a selector or a known width", () => {
    const settled = { key: LINK_IMAGE_KEY, bucket: "aphrodite", original: true, pending: false };

    expect(resolveLink(Option.none())).toStrictEqual(settled);
    expect(resolveLink(selectorOf(768, "webp"), null)).toStrictEqual(settled);
  });
});

describe("resolveFaviconVariant", () => {
  const resolveFavicon = (selector: Option.Option<VariantSelector>, transformedAt: Date | null) =>
    resolveFaviconVariant({ iconKey: FAVICON_KEY, width: 180, transformedAt, selector });

  it("serves the webp rung whatever format was asked", () => {
    expect(resolveFavicon(selectorOf(48, "avif"), STAMPED_AT)).toStrictEqual({
      key: `${FAVICON_KEY}__v/w32.webp`,
      bucket: "aphrodite",
      original: false,
      pending: false,
    });
    expect(resolveFavicon(selectorOf(128, "jpeg"), STAMPED_AT).key).toBe(
      `${FAVICON_KEY}__v/w64.webp`,
    );
  });

  it("keeps a small icon on its only rung", () => {
    expect(
      resolveFaviconVariant({
        iconKey: FAVICON_KEY,
        width: 16,
        transformedAt: STAMPED_AT,
        selector: selectorOf(64, "webp"),
      }).key,
    ).toBe(`${FAVICON_KEY}__v/w32.webp`);
  });

  it("serves the pending original until the icon is stamped", () => {
    expect(resolveFavicon(selectorOf(32, "webp"), null)).toStrictEqual({
      key: FAVICON_KEY,
      bucket: "aphrodite",
      original: true,
      pending: true,
    });
  });
});
