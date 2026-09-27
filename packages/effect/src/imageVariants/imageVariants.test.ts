import { describe, expect, it } from "@effect/vitest";
import { Option } from "effect";
import {
  ATTACHMENT_IMAGE_WIDTHS,
  allEntityVariantKeys,
  allLinkVariantKeys,
  attachmentPageVariantKey,
  attachmentVariantKey,
  attachmentVariantPrefix,
  attachmentWidths,
  cdnPrefixesForStage,
  downloadWidth,
  entityVariantKey,
  FAVICON_IMAGE_WIDTHS,
  hasRenderedPages,
  IMAGE_VARIANT_FORMATS,
  isRasterImageMimeType,
  isTransformableFile,
  isTransformableMimeType,
  LADDER_REVISION,
  LINK_IMAGE_WIDTHS,
  modelInputWidth,
  PAGE_RENDER_MAX_WIDTH,
  type PlannedVariant,
  planPageVariants,
  planVariants,
  RENDERED_PAGES_MAX,
  selectVariant,
  stripKnownCdnPrefixes,
  webFaviconKey,
  webPageImageKey,
} from "./index";

const ORIGINAL_KEY = "uploads/team123/photo.png";

const shapes = (plan: readonly PlannedVariant[]) =>
  plan.map(({ format, width, animated }) => `${animated ? "animated " : ""}${format}@${width}`);

const stillPlan = (width: number) =>
  planVariants({ context: "attachment", source: { width, animated: false } });

const linkPlan = (width: number, animated = false) =>
  planVariants({ context: "link", source: { width, animated } });

const faviconPlan = (width: number) =>
  planVariants({ context: "favicon", source: { width, animated: false } });

const CONTENT_HASH = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";

describe("LADDER_REVISION", () => {
  it("starts at one", () => {
    expect(LADDER_REVISION).toBe(1);
  });
});

describe("attachmentWidths", () => {
  it("returns the full ladder when the source width is unknown", () => {
    expect(attachmentWidths()).toStrictEqual([...ATTACHMENT_IMAGE_WIDTHS]);
  });

  it.each([
    [100, [100]],
    [320, [320]],
    [500, [320, 500]],
    [768, [320, 768]],
    [2000, [320, 768, 1536, 2000]],
    [2560, [320, 768, 1536, 2560]],
    [3000, [320, 768, 1536, 2560]],
  ])("trims the ladder for a %ipx source", (width, expected) => {
    expect(attachmentWidths(width)).toStrictEqual(expected);
  });
});

describe("modelInputWidth", () => {
  it.each([
    [100, 100],
    [1536, 1536],
    [3000, 1536],
  ])("caps a %ipx source at %i", (width, expected) => {
    expect(modelInputWidth(width)).toBe(expected);
  });
});

describe("downloadWidth", () => {
  it.each([
    [100, 100],
    [2000, 2000],
    [2560, 2560],
    [3000, 2560],
  ])("caps a %ipx source at %i", (width, expected) => {
    expect(downloadWidth(width)).toBe(expected);
  });
});

describe("planVariants", () => {
  it.each([
    [100, ["avif@100", "webp@100", "jpeg@100"]],
    [500, ["avif@320", "webp@320", "avif@500", "webp@500", "jpeg@500"]],
    [
      2000,
      [
        "avif@320",
        "webp@320",
        "avif@768",
        "webp@768",
        "avif@1536",
        "webp@1536",
        "avif@2000",
        "webp@2000",
        "jpeg@1536",
        "jpeg@2000",
      ],
    ],
    [
      3000,
      [
        "avif@320",
        "webp@320",
        "avif@768",
        "webp@768",
        "avif@1536",
        "webp@1536",
        "avif@2560",
        "webp@2560",
        "jpeg@1536",
        "jpeg@2560",
      ],
    ],
  ])("plans a %ipx still attachment", (width, expected) => {
    expect(shapes(stillPlan(width))).toStrictEqual(expected);
  });

  const jpegRungs = (plan: readonly PlannedVariant[]) =>
    plan.filter(({ format }) => format === "jpeg");

  it.each([
    [1000, [1000]],
    [1536, [1536]],
    [2000, [1536, 2000]],
    [3000, [1536, 2560]],
  ])("plans jpeg model and download rungs for a %ipx still", (width, expected) => {
    expect(jpegRungs(stillPlan(width))).toStrictEqual(
      expected.map((rung) => ({ width: rung, format: "jpeg", animated: false, fit: "width" })),
    );
  });

  it("plans still jpeg model and download posters for a wide animated source", () => {
    expect(
      jpegRungs(planVariants({ context: "attachment", source: { width: 2000, animated: true } })),
    ).toStrictEqual([
      { width: 1536, format: "jpeg", animated: false, fit: "width" },
      { width: 2000, format: "jpeg", animated: false, fit: "width" },
    ]);
  });

  it("plans animated webp at every width plus a still jpeg poster", () => {
    expect(
      planVariants({ context: "attachment", source: { width: 1000, animated: true } }),
    ).toStrictEqual([
      { width: 320, format: "webp", animated: true, fit: "width" },
      { width: 768, format: "webp", animated: true, fit: "width" },
      { width: 1000, format: "webp", animated: true, fit: "width" },
      { width: 1000, format: "jpeg", animated: false, fit: "width" },
    ]);
  });

  it("plans webp avatars plus one jpeg regardless of the source", () => {
    const expected = ["webp@64", "webp@128", "webp@256", "jpeg@128"];

    expect(shapes(planVariants({ context: "avatar" }))).toStrictEqual(expected);
    expect(
      shapes(planVariants({ context: "avatar", source: { width: 32, animated: true } })),
    ).toStrictEqual(expected);
  });

  it("plans avif and webp banners regardless of the source", () => {
    const expected = ["avif@512", "webp@512", "avif@1024", "webp@1024", "avif@2048", "webp@2048"];

    expect(shapes(planVariants({ context: "banner" }))).toStrictEqual(expected);
    expect(
      shapes(planVariants({ context: "banner", source: { width: 100, animated: false } })),
    ).toStrictEqual(expected);
  });

  it.each(["avatar", "banner"] as const)("fits every %s rung by width", (context) => {
    expect(planVariants({ context }).every(({ fit }) => fit === "width")).toBe(true);
  });

  it.each([
    [undefined, false],
    [{ width: 512, animated: false }, false],
    [{ width: 512, animated: true }, true],
  ])("plans three webp emoji rungs fitted inside a square for source %j", (source, animated) => {
    expect(planVariants({ context: "emoji", source })).toStrictEqual([
      { width: 32, format: "webp", animated, fit: "inside" },
      { width: 64, format: "webp", animated, fit: "inside" },
      { width: 128, format: "webp", animated, fit: "inside" },
    ]);
  });
});

describe("planVariants for links", () => {
  it("exposes the link and favicon rungs", () => {
    expect(LINK_IMAGE_WIDTHS).toStrictEqual([320, 768, 1536]);
    expect(FAVICON_IMAGE_WIDTHS).toStrictEqual([32, 64]);
  });

  it.each([
    [100, ["avif@100", "webp@100", "jpeg@100"]],
    [320, ["avif@320", "webp@320", "jpeg@320"]],
    [500, ["avif@320", "webp@320", "avif@500", "webp@500", "jpeg@500"]],
    [1200, ["avif@320", "webp@320", "avif@768", "webp@768", "avif@1200", "webp@1200", "jpeg@1200"]],
    [1536, ["avif@320", "webp@320", "avif@768", "webp@768", "avif@1536", "webp@1536", "jpeg@1536"]],
    [4000, ["avif@320", "webp@320", "avif@768", "webp@768", "avif@1536", "webp@1536", "jpeg@1536"]],
  ])("plans a %ipx link image", (width, expected) => {
    expect(shapes(linkPlan(width))).toStrictEqual(expected);
  });

  it("renders an animated link image as the same still ladder", () => {
    expect(linkPlan(1200, true)).toStrictEqual(linkPlan(1200));
    expect(linkPlan(1200, true).some(({ animated }) => animated)).toBe(false);
  });

  it.each([
    [16, ["webp@32"]],
    [32, ["webp@32"]],
    [48, ["webp@32"]],
    [64, ["webp@32", "webp@64"]],
    [512, ["webp@32", "webp@64"]],
  ])("plans webp favicons for a %ipx source", (width, expected) => {
    expect(shapes(faviconPlan(width))).toStrictEqual(expected);
  });
});

describe("selectVariant", () => {
  const plan = stillPlan(3000);

  it.each([
    [640, "webp", 320],
    [768, "avif", 768],
    [1000, "avif", 768],
    [99_999, "webp", 2560],
    [10, "avif", 320],
  ] as const)("clamps w=%i f=%s to the %i rung", (width, format, expected) => {
    expect(selectVariant({ plan, width, format })).toStrictEqual(
      Option.some({ width: expected, format, animated: false, fit: "width" }),
    );
  });

  it.each([
    [320, 1536],
    [1536, 1536],
    [2000, 1536],
    [2560, 2560],
    [99_999, 2560],
  ])("serves w=%i f=jpeg from the %i jpeg rung", (width, expected) => {
    expect(selectVariant({ plan, width, format: "jpeg" })).toStrictEqual(
      Option.some({ width: expected, format: "jpeg", animated: false, fit: "width" }),
    );
  });

  it("serves animated webp for any format on an animated plan", () => {
    const animatedPlan = planVariants({
      context: "attachment",
      source: { width: 1000, animated: true },
    });

    expect(selectVariant({ plan: animatedPlan, width: 800, format: "avif" })).toStrictEqual(
      Option.some({ width: 768, format: "webp", animated: true, fit: "width" }),
    );
    expect(selectVariant({ plan: animatedPlan, width: 5000, format: "jpeg" })).toStrictEqual(
      Option.some({ width: 1000, format: "webp", animated: true, fit: "width" }),
    );
  });

  it("clamps avatar requests within their format", () => {
    const avatarPlan = planVariants({ context: "avatar" });

    expect(selectVariant({ plan: avatarPlan, width: 96, format: "webp" })).toStrictEqual(
      Option.some({ width: 64, format: "webp", animated: false, fit: "width" }),
    );
    expect(selectVariant({ plan: avatarPlan, width: 16, format: "jpeg" })).toStrictEqual(
      Option.some({ width: 128, format: "jpeg", animated: false, fit: "width" }),
    );
  });

  it.each([
    [70, 64],
    [10, 32],
  ])("serves an emoji request for w=%i from the %i rung", (width, expected) => {
    expect(
      selectVariant({ plan: planVariants({ context: "emoji" }), width, format: "webp" }),
    ).toStrictEqual(
      Option.some({ width: expected, format: "webp", animated: false, fit: "inside" }),
    );
  });

  it("clamps a small link request up to the first rung", () => {
    expect(selectVariant({ plan: linkPlan(2000), width: 96, format: "avif" })).toStrictEqual(
      Option.some({ width: 320, format: "avif", animated: false, fit: "width" }),
    );
    expect(selectVariant({ plan: linkPlan(2000), width: 96, format: "jpeg" })).toStrictEqual(
      Option.some({ width: 1536, format: "jpeg", animated: false, fit: "width" }),
    );
  });

  it("clamps favicon requests down to the widest rung that fits", () => {
    expect(selectVariant({ plan: faviconPlan(128), width: 48, format: "webp" })).toStrictEqual(
      Option.some({ width: 32, format: "webp", animated: false, fit: "width" }),
    );
    expect(selectVariant({ plan: faviconPlan(128), width: 16, format: "webp" })).toStrictEqual(
      Option.some({ width: 32, format: "webp", animated: false, fit: "width" }),
    );
    expect(selectVariant({ plan: faviconPlan(128), width: 256, format: "webp" })).toStrictEqual(
      Option.some({ width: 64, format: "webp", animated: false, fit: "width" }),
    );
    expect(selectVariant({ plan: faviconPlan(128), width: 64, format: "jpeg" })).toStrictEqual(
      Option.none(),
    );
  });

  it("returns none when no rung matches the format", () => {
    expect(
      selectVariant({ plan: planVariants({ context: "banner" }), width: 512, format: "jpeg" }),
    ).toStrictEqual(Option.none());
    expect(selectVariant({ plan: [], width: 512, format: "webp" })).toStrictEqual(Option.none());
  });
});

describe("variant keys", () => {
  it("prefixes attachment variants by organization and upload", () => {
    expect(attachmentVariantPrefix({ orgId: "org1", fileUploadId: "file1" })).toBe(
      "org1/variants/file1/",
    );
    expect(
      attachmentVariantKey({ orgId: "org1", fileUploadId: "file1", width: 768, format: "avif" }),
    ).toBe("org1/variants/file1/w768.avif");
  });

  it.each(IMAGE_VARIANT_FORMATS)("suffixes entity keys with the %s extension", (format) => {
    expect(entityVariantKey({ originalKey: ORIGINAL_KEY, width: 128, format })).toBe(
      `${ORIGINAL_KEY}__v/w128.${format}`,
    );
  });

  it("lists every avatar variant key", () => {
    expect(allEntityVariantKeys(ORIGINAL_KEY, "avatar")).toStrictEqual([
      `${ORIGINAL_KEY}__v/w64.webp`,
      `${ORIGINAL_KEY}__v/w128.webp`,
      `${ORIGINAL_KEY}__v/w256.webp`,
      `${ORIGINAL_KEY}__v/w128.jpeg`,
    ]);
  });

  it("lists every emoji variant key", () => {
    expect(allEntityVariantKeys("customEmoji/x/y.png", "emoji")).toStrictEqual([
      "customEmoji/x/y.png__v/w32.webp",
      "customEmoji/x/y.png__v/w64.webp",
      "customEmoji/x/y.png__v/w128.webp",
    ]);
  });

  it("lists every banner variant key", () => {
    expect(allEntityVariantKeys(ORIGINAL_KEY, "banner")).toHaveLength(6);
  });
});

describe("web image keys", () => {
  it("keys a web page image by page and the first 16 hex of its content hash", () => {
    expect(webPageImageKey({ webPageId: "page1", contentHash: CONTENT_HASH })).toBe(
      "web/pages/page1/0123456789abcdef",
    );
  });

  it("keys a favicon by favicon and the first 16 hex of its content hash", () => {
    expect(webFaviconKey({ faviconId: "icon1", contentHash: CONTENT_HASH })).toBe(
      "web/favicons/icon1/0123456789abcdef",
    );
  });

  it("lists every link variant key for the source width", () => {
    const originalKey = webPageImageKey({ webPageId: "page1", contentHash: CONTENT_HASH });

    expect(allLinkVariantKeys(originalKey, 500)).toStrictEqual([
      `${originalKey}__v/w320.avif`,
      `${originalKey}__v/w320.webp`,
      `${originalKey}__v/w500.avif`,
      `${originalKey}__v/w500.webp`,
      `${originalKey}__v/w500.jpeg`,
    ]);
    expect(allLinkVariantKeys(originalKey, 4000)).toHaveLength(7);
  });
});

describe("isRasterImageMimeType", () => {
  it.each(["image/jpeg", "IMAGE/PNG", "Image/Avif", "image/apng", "image/gif", "image/webp"])(
    "accepts %s",
    (mimeType) => {
      expect(isRasterImageMimeType(mimeType)).toBe(true);
    },
  );

  it.each(["image/svg+xml", "IMAGE/SVG+XML", "application/pdf", "image/jpeg; charset=binary", ""])(
    "rejects %s",
    (mimeType) => {
      expect(isRasterImageMimeType(mimeType)).toBe(false);
    },
  );
});

describe("isTransformableMimeType", () => {
  it.each(["application/pdf", "APPLICATION/PDF", "image/png", "IMAGE/JPEG"])(
    "accepts %s",
    (mimeType) => {
      expect(isTransformableMimeType(mimeType)).toBe(true);
    },
  );

  it.each(["video/mp4", "image/svg+xml", "text/plain", ""])("rejects %s", (mimeType) => {
    expect(isTransformableMimeType(mimeType)).toBe(false);
  });
});

describe("hasRenderedPages", () => {
  it.each(["pdf", "iwork"] as const)("renders pages for %s", (kind) => {
    expect(hasRenderedPages(kind)).toBe(true);
  });

  it.each(["image", "document", "presentation", "text", "other"] as const)(
    "renders no pages for %s",
    (kind) => {
      expect(hasRenderedPages(kind)).toBe(false);
    },
  );
});

describe("isTransformableFile", () => {
  it.each([
    ["photo.png", "image/png"],
    ["report.pdf", "application/pdf"],
    ["report.pdf", "application/octet-stream"],
    ["Plan.pages", ""],
    ["Budget.numbers", "application/vnd.apple.numbers"],
    ["Deck.key", "application/x-iwork-keynote-sffkey"],
  ])("accepts %s as %s", (fileName, mimeType) => {
    expect(isTransformableFile({ fileName, mimeType })).toBe(true);
  });

  it.each([
    ["logo.svg", "image/svg+xml"],
    ["notes.docx", "application/vnd.openxmlformats-officedocument.wordprocessingml.document"],
    ["clip.mp4", "video/mp4"],
    ["id_rsa.key", "text/plain"],
  ])("rejects %s as %s", (fileName, mimeType) => {
    expect(isTransformableFile({ fileName, mimeType })).toBe(false);
  });
});

describe("planPageVariants", () => {
  it("plans a still webp thumbnail and a page-sized jpeg", () => {
    expect(planPageVariants()).toStrictEqual([
      { width: 320, format: "webp", animated: false, fit: "inside" },
      { width: 1536, format: "jpeg", animated: false, fit: "inside" },
    ]);
  });

  it("caps rendered pages at twelve and 1536 pixels", () => {
    expect(RENDERED_PAGES_MAX).toBe(12);
    expect(PAGE_RENDER_MAX_WIDTH).toBe(1536);
  });
});

describe("attachmentPageVariantKey", () => {
  const options = { orgId: "org-1", fileUploadId: "file-1", width: 1536, format: "jpeg" } as const;

  it("keys later pages under a page segment", () => {
    expect(attachmentPageVariantKey({ ...options, page: 3 })).toBe(
      "org-1/variants/file-1/p3/w1536.jpeg",
    );
  });

  it("keys the first page with the attachment ladder", () => {
    expect(attachmentPageVariantKey({ ...options, page: 0 })).toBe(attachmentVariantKey(options));
  });
});

describe("cdnPrefixesForStage", () => {
  it("exposes only the public prefix in production", () => {
    expect(cdnPrefixesForStage("production")).toStrictEqual([
      "https://apollo.cdn.reintersect.com/",
    ]);
  });

  it("adds the stage-internal prefix outside production", () => {
    expect(cdnPrefixesForStage("dev")).toStrictEqual([
      "https://apollo.cdn.reintersect.com/",
      "https://dev.apollo.cdn-internal.corp.reintersect.com/",
    ]);
  });
});

describe("stripKnownCdnPrefixes", () => {
  const prefixes = cdnPrefixesForStage("dev");

  it.each(prefixes)("strips the known prefix %s", (prefix) => {
    expect(stripKnownCdnPrefixes(`${prefix}${ORIGINAL_KEY}`, prefixes)).toStrictEqual(
      Option.some(ORIGINAL_KEY),
    );
  });

  it.each(["https://example.com/photo.png", "HTTP://cdn.other.test/photo.png"])(
    "refuses the external url %s",
    (stored) => {
      expect(stripKnownCdnPrefixes(stored, prefixes)).toStrictEqual(Option.none());
    },
  );

  it("passes a bare key through unchanged", () => {
    expect(stripKnownCdnPrefixes(ORIGINAL_KEY, prefixes)).toStrictEqual(Option.some(ORIGINAL_KEY));
  });
});
