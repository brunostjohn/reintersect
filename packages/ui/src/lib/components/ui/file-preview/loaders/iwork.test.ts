import { Effect, Exit } from "effect";
import { strToU8 as fflateStrToU8, zipSync } from "fflate";
import { describe, expect, it } from "vitest";
import { FilePreviewDecodeError } from "#lib/components/ui/file-preview/errors.js";
import { loadIworkPreview } from "./iwork.ts";

const strToU8 = (text: string) => Uint8Array.from(fflateStrToU8(text));

const PDF_BYTES = strToU8("%PDF-1.4 preview");

const JPEG_BYTES = new Uint8Array([0xff, 0xd8, 0xff, 0xd9]);

describe("loadIworkPreview", () => {
  it("prefers the QuickLook PDF", async () => {
    const archive = zipSync({
      "Index/Document.iwa": strToU8("body"),
      "preview.jpg": JPEG_BYTES,
      "QuickLook/Preview.pdf": PDF_BYTES,
    });

    const preview = await Effect.runPromise(loadIworkPreview(archive));

    expect(preview._tag).toBe("pdf");
    if (preview._tag !== "pdf") return;
    expect(Array.from(preview.bytes)).toEqual(Array.from(PDF_BYTES));
  });

  it("falls back to the preview image", async () => {
    const archive = zipSync({ "Index/Document.iwa": strToU8("body"), "preview.jpg": JPEG_BYTES });

    const preview = await Effect.runPromise(loadIworkPreview(archive));

    expect(preview._tag).toBe("image");
    if (preview._tag !== "image") return;
    expect(preview.blob.type).toBe("image/jpeg");
    expect(preview.blob.size).toBe(JPEG_BYTES.byteLength);
  });

  it("fails to decode an archive without a preview", async () => {
    const archive = zipSync({ "Index/Document.iwa": strToU8("body") });

    const exit = await Effect.runPromiseExit(loadIworkPreview(archive));

    expect(exit).toStrictEqual(Exit.fail(new FilePreviewDecodeError()));
  });

  it("fails to decode bytes that are not a zip archive", async () => {
    const exit = await Effect.runPromiseExit(loadIworkPreview(strToU8("not a zip")));

    expect(exit).toStrictEqual(Exit.fail(new FilePreviewDecodeError()));
  });
});
