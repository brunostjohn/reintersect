import { describe, expect, it } from "@effect/vitest";
import { getAgentConversationPermalink } from "@reintersect/effect/schema";
import { appUrl } from "@reintersect/effect/utils";
import { Effect, Exit, Layer } from "effect";
import { AssetNotFoundError } from "#assets/accessibleAsset";
import { DERIVATION_MAX_BYTES } from "#assets/deriveAsset";
import {
  type AccessibleAssetLayerOptions,
  ASSET_CALLER,
  accessibleAssetLayer,
} from "#testFixtures/accessibleAsset";
import { AssetViewContext, ViewAssetLive } from "./viewAsset";

interface FixtureOptions extends AccessibleAssetLayerOptions {
  readonly codingEnabled?: boolean;
  readonly inputModalities: ReadonlyArray<string>;
}

const CONVERSATION_URL = getAgentConversationPermalink({
  origin: appUrl,
  conversationId: "conversation-1",
});

const escapePdfText = (text: string) => text.replace(/[\\()]/gu, (character) => `\\${character}`);

const onePagePdf = (line: string) => {
  const stream = `BT\n/F1 10 Tf\n20 780 Td\n(${escapePdfText(line)}) Tj\nET`;
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [4 0 R] /Count 1 >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents 5 0 R >>",
    `<< /Length ${Buffer.byteLength(stream)} >>\nstream\n${stream}\nendstream`,
  ];
  const header = "%PDF-1.4\n";
  const bodies = objects.map((object, index) => `${index + 1} 0 obj\n${object}\nendobj\n`);
  const offsets = bodies.map(
    (_, index) =>
      Buffer.byteLength(header) +
      bodies.slice(0, index).reduce((total, body) => total + Buffer.byteLength(body), 0),
  );
  const xrefOffset = Buffer.byteLength(header + bodies.join(""));
  const xref = [
    "xref",
    `0 ${objects.length + 1}`,
    "0000000000 65535 f ",
    ...offsets.map((offset) => `${String(offset).padStart(10, "0")} 00000 n `),
    "trailer",
    `<< /Size ${objects.length + 1} /Root 1 0 R >>`,
    "startxref",
    String(xrefOffset),
    "%%EOF",
  ].join("\n");

  return new TextEncoder().encode(`${header}${bodies.join("")}${xref}\n`);
};

const fixture = ({ codingEnabled = true, inputModalities, ...assets }: FixtureOptions) => {
  const test = accessibleAssetLayer(assets);

  return {
    layer: Layer.merge(
      test.layer,
      Layer.succeed(AssetViewContext, { codingEnabled, inputModalities }),
    ),
    reads: test.reads,
  };
};

const image = {
  id: "asset-image",
  fileName: "diagram.png",
  mimeType: "image/png",
  fileSize: 3,
  memberId: ASSET_CALLER.memberId,
};
const pdf = {
  id: "asset-pdf",
  fileName: "spec.pdf",
  mimeType: "application/pdf",
  fileSize: 3,
  memberId: ASSET_CALLER.memberId,
};
const notes = {
  id: "asset-text",
  fileName: "notes.md",
  mimeType: "text/markdown",
  fileSize: 11,
  memberId: ASSET_CALLER.memberId,
};

describe("ViewAsset", () => {
  it.effect("delivers images natively without reading bytes when the model sees images", () => {
    const test = fixture({ files: [image], inputModalities: ["text", "image"] });

    return Effect.gen(function* () {
      const result = yield* ViewAssetLive({ assetId: image.id });

      expect(result).toStrictEqual({
        assetId: image.id,
        fileName: image.fileName,
        mediaCategory: "image",
        fileSize: 3,
        url: CONVERSATION_URL,
        delivery: "native",
      });
      expect(test.reads).toEqual([]);
    }).pipe(Effect.provide(test.layer));
  });

  it.effect("delivers PDFs natively when the model reads PDFs", () => {
    const test = fixture({ files: [pdf], inputModalities: ["text", "pdf"] });

    return Effect.gen(function* () {
      const result = yield* ViewAssetLive({ assetId: pdf.id });

      expect(result.delivery).toBe("native");
      expect(result.mediaCategory).toBe("pdf");
    }).pipe(Effect.provide(test.layer));
  });

  it.effect("returns text files inline", () => {
    const test = fixture({
      files: [notes],
      bytes: new TextEncoder().encode("# Launch\nGo"),
      inputModalities: ["text"],
    });

    return Effect.gen(function* () {
      const result = yield* ViewAssetLive({ assetId: notes.id });

      expect(result).toMatchObject({
        delivery: "text",
        mediaCategory: "text",
        text: "# Launch\nGo",
      });
      expect(test.reads).toEqual([`org-1/agent-attachments/${notes.id}`]);
    }).pipe(Effect.provide(test.layer));
  });

  it.effect("extracts PDF text when the model cannot read PDFs", () => {
    const test = fixture({
      files: [pdf],
      bytes: onePagePdf("Quarterly launch plan"),
      inputModalities: ["text", "image"],
    });

    return Effect.gen(function* () {
      const result = yield* ViewAssetLive({ assetId: pdf.id });

      expect(result.delivery).toBe("text");
      expect(result.text).toContain("Quarterly launch plan");
      expect(result.note).toBe(
        "Extracted text only. Use DownloadAsset to inspect layout or figures.",
      );
    }).pipe(Effect.provide(test.layer));
  });

  it.effect("points to DownloadAsset for images when the model cannot see images", () => {
    const test = fixture({ files: [image], inputModalities: ["text"] });

    return Effect.gen(function* () {
      const result = yield* ViewAssetLive({ assetId: image.id });

      expect(result.delivery).toBe("unsupported");
      expect(result.note).toContain("DownloadAsset");
      expect(test.reads).toEqual([]);
    }).pipe(Effect.provide(test.layer));
  });

  it.effect("falls back when a file exceeds the native input cap", () => {
    const largeImage = { ...image, fileSize: 21 * 1024 * 1024 };
    const largePdf = { ...pdf, fileSize: 21 * 1024 * 1024 };
    const test = fixture({
      files: [largeImage, largePdf],
      bytes: onePagePdf("Oversized appendix"),
      inputModalities: ["text", "image", "pdf"],
    });

    return Effect.gen(function* () {
      const imageResult = yield* ViewAssetLive({ assetId: largeImage.id });
      const pdfResult = yield* ViewAssetLive({ assetId: largePdf.id });

      expect(imageResult.delivery).toBe("unsupported");
      expect(imageResult.note).toContain("20 MB");
      expect(pdfResult.delivery).toBe("text");
      expect(pdfResult.text).toContain("Oversized appendix");
    }).pipe(Effect.provide(test.layer));
  });

  it.effect("opens a chat attachment from a conversation shared with the caller", () => {
    const test = fixture({
      files: [{ ...image, memberId: "member-2" }],
      inputModalities: ["image"],
      sharedWithCaller: true,
    });

    return Effect.gen(function* () {
      const result = yield* ViewAssetLive({ assetId: image.id });

      expect(result.delivery).toBe("native");
    }).pipe(Effect.provide(test.layer));
  });

  it.effect("reports another member's attachment as not found to a stranger", () => {
    const test = fixture({
      files: [{ ...image, memberId: "member-2" }],
      inputModalities: ["image"],
    });

    return Effect.gen(function* () {
      const exit = yield* Effect.exit(ViewAssetLive({ assetId: image.id }));

      expect(Exit.isFailure(exit)).toBe(true);
      expect(exit).toStrictEqual(
        Exit.fail(
          new AssetNotFoundError({
            assetId: image.id,
            guidance: `Asset ${image.id} was not found or is not accessible. Use an asset ID from a message marker or an attachments list.`,
            message: `Asset ${image.id} was not found or is not accessible. Use an asset ID from a message marker or an attachments list.`,
          }),
        ),
      );
      expect(test.reads).toEqual([]);
    }).pipe(Effect.provide(test.layer));
  });

  it.effect("reports a missing asset as not found", () => {
    const test = fixture({ files: [], inputModalities: ["image"] });

    return Effect.gen(function* () {
      const error = yield* Effect.flip(ViewAssetLive({ assetId: "asset-missing" }));

      expect(error._tag).toBe("AssetNotFoundError");
    }).pipe(Effect.provide(test.layer));
  });

  it.effect("says a file cannot be inspected further when coding tools are off", () => {
    const test = fixture({ files: [image], codingEnabled: false, inputModalities: ["text"] });

    return Effect.gen(function* () {
      const result = yield* ViewAssetLive({ assetId: image.id });

      expect(result.delivery).toBe("unsupported");
      expect(result.note).toBe(
        "This model cannot view images. It cannot be inspected further in this conversation.",
      );
    }).pipe(Effect.provide(test.layer));
  });

  it.effect("drops the DownloadAsset hint from PDF text notes when coding tools are off", () => {
    const test = fixture({
      files: [pdf],
      bytes: onePagePdf("Quarterly launch plan"),
      codingEnabled: false,
      inputModalities: ["text"],
    });

    return Effect.gen(function* () {
      const result = yield* ViewAssetLive({ assetId: pdf.id });

      expect(result.delivery).toBe("text");
      expect(result.note).toBe(
        "Extracted text only. It cannot be inspected further in this conversation.",
      );
    }).pipe(Effect.provide(test.layer));
  });

  it.effect("refuses to extract a PDF above the derivation ceiling without reading it", () => {
    const hugePdf = { ...pdf, fileSize: DERIVATION_MAX_BYTES + 1 };
    const test = fixture({ files: [hugePdf], inputModalities: ["text"] });

    return Effect.gen(function* () {
      const result = yield* ViewAssetLive({ assetId: hugePdf.id });

      expect(result).toMatchObject({
        delivery: "unsupported",
        note: "This PDF is too large to read here. Use DownloadAsset to inspect it in the sandbox.",
      });
      expect(test.reads).toEqual([]);
    }).pipe(Effect.provide(test.layer));
  });
});
