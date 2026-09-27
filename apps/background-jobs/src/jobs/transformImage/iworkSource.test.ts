import { describe, expect, it } from "@effect/vitest";
import { Effect, Option } from "effect";
import { strToU8, zipSync } from "fflate";
import { readIworkPreviewPdf } from "./iworkSource";

const PREVIEW_PDF = strToU8("%PDF-1.7 preview");

describe("readIworkPreviewPdf", () => {
  it.effect("reads the QuickLook preview PDF from an iWork package", () =>
    Effect.gen(function* () {
      const archive = zipSync({
        "Index/Document.iwa": strToU8("iwa"),
        "QuickLook/Preview.pdf": PREVIEW_PDF,
        "QuickLook/Thumbnail.jpg": strToU8("jpeg"),
      });

      expect(yield* readIworkPreviewPdf(archive)).toStrictEqual(Option.some(PREVIEW_PDF));
    }),
  );

  it.effect("finds nothing in a package without a preview PDF", () =>
    Effect.gen(function* () {
      const archive = zipSync({ "QuickLook/Thumbnail.jpg": strToU8("jpeg") });

      expect(yield* readIworkPreviewPdf(archive)).toStrictEqual(Option.none());
    }),
  );

  it.effect("finds nothing in bytes that are not a zip archive", () =>
    Effect.gen(function* () {
      expect(yield* readIworkPreviewPdf(strToU8("not a zip"))).toStrictEqual(Option.none());
    }),
  );
});
