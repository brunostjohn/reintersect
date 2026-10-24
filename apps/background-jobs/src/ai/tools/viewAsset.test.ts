import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { getAgentConversationPermalink } from "@reintersect/effect/schema";
import { appUrl } from "@reintersect/effect/utils";
import { Effect, Exit, Layer } from "effect";
import { AssetNotFoundError } from "#assets/accessibleAsset";
import { DERIVATION_MAX_BYTES, OFFICE_DERIVATION_MAX_BYTES } from "#assets/limits";
import {
  type AccessibleAssetLayerOptions,
  ASSET_CALLER,
  accessibleAssetLayer,
} from "#testFixtures/accessibleAsset";
import { buildDocx, buildPptx, buildXlsx } from "#testFixtures/documents";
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

interface PrismaOverrides {
  readonly bucket?: string;
  readonly cueQueries?: Array<unknown>;
}

const fixture = ({
  codingEnabled = true,
  inputModalities,
  ...assets
}: FixtureOptions & PrismaOverrides) => {
  const { bucket, cueQueries, ...rows } = assets;
  const test = accessibleAssetLayer(rows);
  const prisma = Layer.effect(
    PrismaService,
    Effect.map(
      PrismaService,
      (db) =>
        ({
          ...db,
          fileUpload: {
            findUnique: (args: never) =>
              db.fileUpload
                .findUnique(args)
                .pipe(
                  Effect.map((row) =>
                    row === null || bucket === undefined ? row : { ...row, bucket },
                  ),
                ),
          },
          videoAssetTranscriptCue: {
            findMany: (args: { readonly where: { readonly startMs?: unknown } }) => {
              cueQueries?.push(args);

              return args.where.startMs === undefined
                ? Effect.succeed(
                    (rows.cues ?? []).map(({ startMs, endMs, text }) => ({ startMs, endMs, text })),
                  )
                : db.videoAssetTranscriptCue.findMany(args as never);
            },
          },
        }) as never,
    ),
  ).pipe(Layer.provide(test.layer));

  return {
    layer: Layer.mergeAll(
      test.layer,
      prisma,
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
const docx = {
  id: "asset-docx",
  fileName: "brief.docx",
  mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  fileSize: 3,
  memberId: ASSET_CALLER.memberId,
};
const xlsx = {
  id: "asset-xlsx",
  fileName: "forecast.xlsx",
  mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  fileSize: 3,
  memberId: ASSET_CALLER.memberId,
};
const pptx = {
  id: "asset-pptx",
  fileName: "roadmap.pptx",
  mimeType: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  fileSize: 3,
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

  it.effect.each([
    {
      file: docx,
      bytes: buildDocx(["Launch brief", "Ship on Friday"]),
      expected: "Ship on Friday",
    },
    {
      file: xlsx,
      bytes: buildXlsx([
        ["Quarter", "Revenue"],
        ["Q3", 42],
      ]),
      expected: "Revenue",
    },
    { file: pptx, bytes: buildPptx(["Roadmap", "Beta in October"]), expected: "Beta in October" },
  ])("returns extracted text for $file.fileName", ({ file, bytes, expected }) => {
    const test = fixture({ files: [file], bytes, inputModalities: ["text", "image", "pdf"] });

    return Effect.gen(function* () {
      const result = yield* ViewAssetLive({ assetId: file.id });

      expect(result.delivery).toBe("text");
      expect(result.text).toContain(expected);
      expect(result.note).toBe(
        "Extracted text only. Use DownloadAsset to inspect formatting or formulas.",
      );
      expect(test.reads).toEqual([`org-1/agent-attachments/${file.id}`]);
    }).pipe(Effect.provide(test.layer));
  });

  it.effect("reports a legacy Word file as a type that cannot be shown", () => {
    const legacy = {
      ...docx,
      id: "asset-doc",
      fileName: "brief.doc",
      mimeType: "application/msword",
    };
    const test = fixture({ files: [legacy], inputModalities: ["text"] });

    return Effect.gen(function* () {
      const result = yield* ViewAssetLive({ assetId: legacy.id });

      expect(result).toMatchObject({
        delivery: "unsupported",
        mediaCategory: "document",
        note: "This file type cannot be shown here. Use DownloadAsset to inspect it in the sandbox.",
      });
    }).pipe(Effect.provide(test.layer));
  });

  it.effect("refuses to extract an office file above the byte cap without reading it", () => {
    const hugeDocx = { ...docx, fileSize: OFFICE_DERIVATION_MAX_BYTES + 1 };
    const test = fixture({ files: [hugeDocx], inputModalities: ["text"] });

    return Effect.gen(function* () {
      const result = yield* ViewAssetLive({ assetId: hugeDocx.id });

      expect(result).toMatchObject({
        delivery: "unsupported",
        note: "This file is too large to read here. Use DownloadAsset to inspect it in the sandbox.",
      });
      expect(test.reads).toEqual([]);
    }).pipe(Effect.provide(test.layer));
  });

  it.effect("reports the preview kind as the media category", () => {
    const song = {
      id: "asset-audio",
      fileName: "demo.mp3",
      mimeType: "audio/mpeg",
      fileSize: 3,
      memberId: ASSET_CALLER.memberId,
    };
    const test = fixture({
      files: [docx, song],
      bytes: buildDocx(["Launch brief"]),
      inputModalities: ["text"],
    });

    return Effect.gen(function* () {
      const docxResult = yield* ViewAssetLive({ assetId: docx.id });
      const songResult = yield* ViewAssetLive({ assetId: song.id });

      expect(docxResult.mediaCategory).toBe("document");
      expect(songResult).toMatchObject({ mediaCategory: "audio", delivery: "unsupported" });
    }).pipe(Effect.provide(test.layer));
  });

  it.effect("keeps returning CSV files inline as text", () => {
    const csv = {
      id: "asset-csv",
      fileName: "data.csv",
      mimeType: "text/csv",
      fileSize: 16,
      memberId: ASSET_CALLER.memberId,
    };
    const test = fixture({
      files: [csv],
      bytes: new TextEncoder().encode("quarter,revenue\n"),
      inputModalities: ["text"],
    });

    return Effect.gen(function* () {
      const result = yield* ViewAssetLive({ assetId: csv.id });

      expect(result).toMatchObject({
        delivery: "text",
        mediaCategory: "spreadsheet",
        text: "quarter,revenue\n",
      });
    }).pipe(Effect.provide(test.layer));
  });

  describe("videos", () => {
    const readyVideo = {
      status: "Ready" as const,
      playbackId: "playback-1",
      durationMs: 90_000,
      transcriptStatus: "Ready" as const,
      staticRenditionStatus: "Ready" as const,
    };
    const video = {
      id: "asset-video",
      fileName: "demo.mp4",
      mimeType: "video/mp4",
      fileSize: 3,
      memberId: ASSET_CALLER.memberId,
      videoAsset: readyVideo,
    };
    const cue = (seq: number, startMs: number, text: string) => ({
      fileUploadId: video.id,
      seq,
      startMs,
      endMs: startMs + 4000,
      text,
    });
    const cues = [
      cue(1, 2000, "Welcome to the launch review."),
      cue(2, 40_000, "The rollout starts Monday."),
      cue(3, 70_000, "Questions at the end."),
    ];

    it.effect("says a video without a processing record cannot be viewed", () => {
      const test = fixture({
        files: [{ ...video, videoAsset: null }],
        inputModalities: ["text", "image"],
      });

      return Effect.gen(function* () {
        const result = yield* ViewAssetLive({ assetId: video.id });

        expect(result).toStrictEqual({
          assetId: video.id,
          fileName: video.fileName,
          mediaCategory: "video",
          fileSize: 3,
          url: CONVERSATION_URL,
          delivery: "unsupported",
          note: "This video has not been processed for viewing. Use DownloadAsset to inspect the original file in the sandbox.",
        });
        expect(test.reads).toEqual([]);
      }).pipe(Effect.provide(test.layer));
    });

    it.effect("asks to try again while the video is processing", () => {
      const test = fixture({
        files: [
          {
            ...video,
            videoAsset: {
              ...readyVideo,
              status: "Preparing" as const,
              durationMs: null,
              transcriptStatus: "Pending" as const,
            },
          },
        ],
        inputModalities: ["text", "image"],
      });

      return Effect.gen(function* () {
        const result = yield* ViewAssetLive({ assetId: video.id });

        expect(result).toMatchObject({
          delivery: "unsupported",
          note: `This video is still processing. If the answer depends on what's in it, call WaitForVideo with asset id ${video.id} to wait for it.`,
        });
        expect(result.video).toStrictEqual({
          status: "processing",
          transcript: "processing",
          fromMs: 0,
          toMs: 0,
          keyframeTimesMs: [],
        });
      }).pipe(Effect.provide(test.layer));
    });

    it.effect("says a failed video could not be processed", () => {
      const test = fixture({
        files: [{ ...video, videoAsset: { ...readyVideo, status: "Errored" as const } }],
        codingEnabled: false,
        inputModalities: ["text"],
      });

      return Effect.gen(function* () {
        const result = yield* ViewAssetLive({ assetId: video.id });

        expect(result.delivery).toBe("unsupported");
        expect(result.note).toBe(
          "This video could not be processed. It cannot be inspected further in this conversation.",
        );
        expect(result.video).toStrictEqual({
          status: "failed",
          durationMs: 90_000,
          transcript: "ready",
          fromMs: 0,
          toMs: 0,
          keyframeTimesMs: [],
        });
      }).pipe(Effect.provide(test.layer));
    });

    it.effect.each([
      { label: "no processing record", videoAsset: null },
      { label: "a failed Mux asset", videoAsset: { ...readyVideo, status: "Errored" as const } },
    ])("does not offer DownloadAsset for a Mux-only video with $label", ({ videoAsset }) => {
      const test = fixture({
        files: [{ ...video, videoAsset }],
        bucket: "mux",
        inputModalities: ["text"],
      });

      return Effect.gen(function* () {
        const result = yield* ViewAssetLive({ assetId: video.id });

        expect(result.delivery).toBe("unsupported");
        expect(result.note).toContain("It cannot be inspected further in this conversation.");
        expect(result.note).not.toContain("DownloadAsset");
      }).pipe(Effect.provide(test.layer));
    });

    it.effect(
      "drops the DownloadAsset hint for a Mux-only video whose rendition was skipped",
      () => {
        const test = fixture({
          files: [
            {
              ...video,
              videoAsset: { ...readyVideo, staticRenditionStatus: "Skipped" as const },
            },
          ],
          bucket: "mux",
          cues,
          inputModalities: ["text"],
        });

        return Effect.gen(function* () {
          const result = yield* ViewAssetLive({ assetId: video.id });

          expect(result.text).toContain("[0:02] Welcome to the launch review.");
          expect(result.text).not.toContain("DownloadAsset");
        }).pipe(Effect.provide(test.layer));
      },
    );

    it.effect("keeps the DownloadAsset hint for a Mux-only video with a ready rendition", () => {
      const test = fixture({ files: [video], bucket: "mux", cues, inputModalities: ["text"] });

      return Effect.gen(function* () {
        const result = yield* ViewAssetLive({ assetId: video.id });

        expect(result.text).toContain("DownloadAsset copies the real video file");
      }).pipe(Effect.provide(test.layer));
    });

    it.effect("clamps a start past the end of the video to its duration", () => {
      const test = fixture({ files: [video], cues, inputModalities: ["text", "image"] });

      return Effect.gen(function* () {
        const result = yield* ViewAssetLive({ assetId: video.id, fromSeconds: 500 });

        expect(result.video).toMatchObject({ fromMs: 90_000, toMs: 90_000, keyframeTimesMs: [] });
        expect(result.text).toContain("Showing: 1:30 to 1:30");
        expect(result.text).toContain("[No transcript in this range.]");
      }).pipe(Effect.provide(test.layer));
    });

    it.effect("leaves the range open when neither the duration nor toSeconds is known", () => {
      const cueQueries: Array<unknown> = [];
      const test = fixture({
        files: [{ ...video, videoAsset: { ...readyVideo, durationMs: null } }],
        cues,
        cueQueries,
        inputModalities: ["text", "image"],
      });

      return Effect.gen(function* () {
        const result = yield* ViewAssetLive({ assetId: video.id, fromSeconds: 30 });

        expect(result.video).toStrictEqual({
          status: "ready",
          transcript: "ready",
          fromMs: 30_000,
          keyframeTimesMs: [],
        });
        expect(result.text).toContain("Showing: from 0:30\n");
        expect(result.text).toContain(
          "[0:40] The rollout starts Monday.\n[1:10] Questions at the end.",
        );
        expect(cueQueries).toStrictEqual([
          {
            where: { fileUploadId: video.id, endMs: { gt: 30_000 } },
            orderBy: { seq: "asc" },
            select: { startMs: true, endMs: true, text: true },
          },
        ]);
      }).pipe(Effect.provide(test.layer));
    });

    it.effect("returns the timestamped transcript with keyframes planned", () => {
      const test = fixture({ files: [video], cues, inputModalities: ["text", "image"] });

      return Effect.gen(function* () {
        const result = yield* ViewAssetLive({ assetId: video.id });

        expect(result.delivery).toBe("text");
        expect(result.text).toContain("still frames sampled from the video follow this result");
        expect(result.text).toContain('Video: "demo.mp4" asset:asset-video');
        expect(result.text).toContain("Duration: 1:30");
        expect(result.text).not.toContain("Showing:");
        expect(result.text).toContain(
          "[0:02] Welcome to the launch review.\n[0:40] The rollout starts Monday.\n[1:10] Questions at the end.",
        );
        expect(result.video).toStrictEqual({
          status: "ready",
          durationMs: 90_000,
          transcript: "ready",
          fromMs: 0,
          toMs: 90_000,
          keyframeTimesMs: [7500, 22_500, 37_500, 52_500, 67_500, 82_500],
        });
      }).pipe(Effect.provide(test.layer));
    });

    it.effect("returns only the header while the transcript is still processing", () => {
      const test = fixture({
        files: [{ ...video, videoAsset: { ...readyVideo, transcriptStatus: "Pending" as const } }],
        cues,
        inputModalities: ["text", "image"],
      });

      return Effect.gen(function* () {
        const result = yield* ViewAssetLive({ assetId: video.id });

        expect(result.delivery).toBe("text");
        expect(result.text).toContain("Transcript: still processing");
        expect(result.text).not.toContain("Welcome");
        expect(result.text).not.toContain("[No transcript in this range.]");
        expect(result.video?.transcript).toBe("processing");
        expect(result.video?.keyframeTimesMs).toHaveLength(6);
      }).pipe(Effect.provide(test.layer));
    });

    it.effect("reads the requested range of the transcript", () => {
      const test = fixture({ files: [video], cues, inputModalities: ["text", "image"] });

      return Effect.gen(function* () {
        const [result, empty, inverted] = yield* Effect.all([
          ViewAssetLive({ assetId: video.id, fromSeconds: 30, toSeconds: 60 }),
          ViewAssetLive({ assetId: video.id, fromSeconds: 50, toSeconds: 60 }),
          ViewAssetLive({ assetId: video.id, fromSeconds: 60, toSeconds: 10 }),
        ]);

        expect(result.text).toContain("Showing: 0:30 to 1:00");
        expect(result.text).toContain("[0:40] The rollout starts Monday.");
        expect(result.text).not.toContain("Welcome");
        expect(result.text).not.toContain("Questions");
        expect(result.video).toMatchObject({
          fromMs: 30_000,
          toMs: 60_000,
          keyframeTimesMs: [32_500, 37_500, 42_500, 47_500, 52_500, 57_500],
        });
        expect(empty.text).toContain("[No transcript in this range.]");
        expect(inverted.video).toMatchObject({ fromMs: 60_000, toMs: 90_000 });
        expect(inverted.text).toContain("[1:10] Questions at the end.");
      }).pipe(Effect.provide(test.layer));
    });

    it.effect("truncates a transcript over the size cap and points at fromSeconds", () => {
      const longText = "word ".repeat(2000).trim();
      const longCues = Array.from({ length: 30 }, (_, index) =>
        cue(index, index * 20_000, `${index} ${longText}`),
      );
      const test = fixture({
        files: [{ ...video, videoAsset: { ...readyVideo, durationMs: 600_000 } }],
        cues: longCues,
        inputModalities: ["text"],
      });

      return Effect.gen(function* () {
        const result = yield* ViewAssetLive({ assetId: video.id });
        const truncatedAtMs = result.video?.transcriptTruncatedAtMs ?? 0;

        expect(truncatedAtMs).toBeGreaterThan(0);
        expect(result.text).toContain(
          `Call ViewAsset with fromSeconds=${truncatedAtMs / 1000} to read on, or use DownloadAsset for the full video.`,
        );
        expect(new TextEncoder().encode(result.text).byteLength).toBeLessThan(130 * 1024);
      }).pipe(Effect.provide(test.layer));
    });

    it.effect("plans no frames when the model cannot see images", () => {
      const test = fixture({ files: [video], cues, inputModalities: ["text"] });

      return Effect.gen(function* () {
        const result = yield* ViewAssetLive({ assetId: video.id });

        expect(result.video?.keyframeTimesMs).toEqual([]);
        expect(result.text).not.toContain("still frames");
      }).pipe(Effect.provide(test.layer));
    });
  });
});

const pageParts = (count: number, charsPerPage = 1000) =>
  Array.from({ length: count }, (_, index) => ({
    kind: "Page" as const,
    index,
    label: String(index + 1),
    text: `Page ${index + 1} body `.padEnd(charsPerPage, "x"),
    figureHeavy: index === 3,
  }));

const longPdf = {
  ...pdf,
  id: "asset-long-pdf",
  fileName: "report.pdf",
  pageCount: 20,
  summaryText: "A twenty page annual report.",
  summaryShort: "Annual report",
  parts: pageParts(20),
};

const workbook = {
  ...xlsx,
  parts: [
    {
      kind: "Sheet" as const,
      index: 0,
      label: "Revenue",
      text: "Quarter,Revenue\nQ1,1\nQ2,2\nQ3,3\nQ4,4",
      meta: { rows: 5, cols: 2, header: ["Quarter", "Revenue"] },
    },
    {
      kind: "Sheet" as const,
      index: 1,
      label: "Summary",
      text: "Total,10",
      meta: { rows: 1, cols: 2, header: ["Total", "10"] },
    },
  ],
};

const sectioned = {
  ...docx,
  parts: [
    { kind: "Section" as const, index: 0, label: "Overview", text: "Plan overview." },
    { kind: "Section" as const, index: 1, label: "Risks", text: "Supply delays." },
  ],
};

const deck = {
  ...pptx,
  parts: [
    { kind: "Slide" as const, index: 0, label: "Title", text: "Roadmap." },
    { kind: "Slide" as const, index: 1, label: "Now", text: "Beta in October." },
    { kind: "Slide" as const, index: 2, label: "Next", text: "Launch in May." },
  ],
};

describe("ViewAsset over derived parts", () => {
  it.effect("opens a long document as an outline and summary without reading its bytes", () => {
    const test = fixture({ files: [longPdf], inputModalities: ["text", "image"] });

    return Effect.gen(function* () {
      const result = yield* ViewAssetLive({ assetId: longPdf.id });

      expect(result).toMatchObject({
        delivery: "outline",
        summary: "A twenty page annual report.",
        shortSummary: "Annual report",
        pageCount: 20,
      });
      expect(result.outline).toHaveLength(20);
      expect(result.outline?.[3]).toStrictEqual({
        kind: "page",
        number: 4,
        label: "4",
        chars: 1000,
        figureHeavy: true,
        ocr: false,
      });
      expect(result.peek?.startsWith("Page 1 body")).toBe(true);
      expect(result.note).toContain("FindInAsset");
      expect(result.text).toBeUndefined();
      expect(test.reads).toEqual([]);
    }).pipe(Effect.provide(test.layer));
  });

  it.effect("keeps today's delivery for a file whose parts are small", () => {
    const test = fixture({
      files: [{ ...notes, parts: [{ kind: "Section", index: 0, label: "notes.md", text: "Go" }] }],
      bytes: new TextEncoder().encode("# Launch\nGo"),
      inputModalities: ["text"],
    });

    return Effect.gen(function* () {
      const result = yield* ViewAssetLive({ assetId: notes.id });

      expect(result).toMatchObject({ delivery: "text", text: "# Launch\nGo" });
    }).pipe(Effect.provide(test.layer));
  });

  it.effect("returns a page range as text with page markers", () => {
    const test = fixture({ files: [longPdf], inputModalities: ["text", "pdf"] });

    return Effect.gen(function* () {
      const result = yield* ViewAssetLive({ assetId: longPdf.id, page: 3, pageEnd: 5 });

      expect(result.delivery).toBe("text");
      expect(result.range).toStrictEqual({ kind: "page", from: 3, to: 5 });
      expect(result.text?.startsWith("[page 3]\nPage 3 body")).toBe(true);
      expect(result.text).toContain("\n\n[page 5]\nPage 5 body");
      expect(result.text).not.toContain("[page 6]");
      expect(test.reads).toEqual([]);
    }).pipe(Effect.provide(test.layer));
  });

  it.effect("reports a page past the end of the document in the note", () => {
    const test = fixture({ files: [longPdf], inputModalities: ["text"] });

    return Effect.gen(function* () {
      const result = yield* ViewAssetLive({ assetId: longPdf.id, page: 40 });

      expect(result).toMatchObject({
        delivery: "unsupported",
        note: "This file has 20 pages; ask for one of those.",
      });
    }).pipe(Effect.provide(test.layer));
  });

  it.effect("slices a sheet's rows and keeps the header row", () => {
    const test = fixture({ files: [workbook], inputModalities: ["text"] });

    return Effect.gen(function* () {
      const result = yield* ViewAssetLive({
        assetId: workbook.id,
        sheet: "revenue",
        rowStart: 3,
        rowEnd: 4,
      });

      expect(result).toMatchObject({
        delivery: "text",
        text: "[sheet Revenue]\nQuarter,Revenue\nQ2,2\nQ3,3",
        range: { kind: "sheet", from: 1, to: 1, rows: { from: 3, to: 4 } },
      });
      expect(result.note).toBeUndefined();
    }).pipe(Effect.provide(test.layer));
  });

  it.effect("points at DownloadAsset for rows beyond the stored ones", () => {
    const tall = {
      ...workbook,
      parts: [{ ...workbook.parts[0], meta: { rows: 5000, cols: 2, header: ["Quarter"] } }],
    };
    const test = fixture({ files: [tall], inputModalities: ["text"] });

    return Effect.gen(function* () {
      const result = yield* ViewAssetLive({
        assetId: tall.id,
        sheet: "1",
        rowStart: 4,
        rowEnd: 2000,
      });

      expect(result.text).toBe("[sheet Revenue]\nQuarter,Revenue\nQ3,3\nQ4,4");
      expect(result.note).toBe(
        "Only the first 5 of its 5000 rows are stored here. Use DownloadAsset to read the remaining rows in the sandbox.",
      );
    }).pipe(Effect.provide(test.layer));
  });

  it.effect("lists the available sheets when the sheet name is unknown", () => {
    const test = fixture({ files: [workbook], inputModalities: ["text"] });

    return Effect.gen(function* () {
      const result = yield* ViewAssetLive({ assetId: workbook.id, sheet: "Costs" });

      expect(result).toMatchObject({
        delivery: "unsupported",
        note: 'No sheet matches "Costs". The sheets are "Revenue", "Summary".',
      });
    }).pipe(Effect.provide(test.layer));
  });

  it.effect("opens a sheet with a numeric name by name before position", () => {
    const years = {
      ...workbook,
      parts: [
        { ...workbook.parts[0], label: "2023", text: "Year,Revenue\n2023,1" },
        { ...workbook.parts[1], label: "2024", text: "Year,Revenue\n2024,2" },
      ],
    };
    const test = fixture({ files: [years], inputModalities: ["text"] });

    return Effect.gen(function* () {
      const byName = yield* ViewAssetLive({ assetId: years.id, sheet: "2024" });
      const byPosition = yield* ViewAssetLive({ assetId: years.id, sheet: "2" });

      expect(byName).toMatchObject({ delivery: "text", range: { kind: "sheet", from: 2, to: 2 } });
      expect(byName.text).toContain("[sheet 2024]");
      expect(byPosition.text).toContain("[sheet 2024]");
    }).pipe(Effect.provide(test.layer));
  });

  it.effect("prefers the exact sheet name over a case-insensitive one", () => {
    const cased = {
      ...workbook,
      parts: [
        { ...workbook.parts[0], label: "totals" },
        { ...workbook.parts[1], label: "Totals" },
      ],
    };
    const test = fixture({ files: [cased], inputModalities: ["text"] });

    return Effect.gen(function* () {
      const exact = yield* ViewAssetLive({ assetId: cased.id, sheet: "Totals" });
      const folded = yield* ViewAssetLive({ assetId: cased.id, sheet: "TOTALS" });

      expect(exact.range).toMatchObject({ from: 2, to: 2 });
      expect(folded.range).toMatchObject({ from: 1, to: 1 });
    }).pipe(Effect.provide(test.layer));
  });

  it.effect("opens the outline when non-ASCII parts exceed the byte budget", () => {
    const greek = {
      ...notes,
      id: "asset-greek",
      parts: [{ kind: "Section" as const, index: 0, label: "notes.md", text: "α".repeat(7000) }],
    };
    const test = fixture({ files: [greek], inputModalities: ["text"] });

    return Effect.gen(function* () {
      const result = yield* ViewAssetLive({ assetId: greek.id });

      expect(result.delivery).toBe("outline");
      expect(test.reads).toEqual([]);
    }).pipe(Effect.provide(test.layer));
  });

  it.effect("reads a PDF page when the model fills every range field", () => {
    const twoPages = { ...longPdf, id: "asset-two-pages", pageCount: 2, parts: pageParts(2) };
    const test = fixture({ files: [twoPages], inputModalities: ["text"] });

    return Effect.gen(function* () {
      const result = yield* ViewAssetLive({
        assetId: twoPages.id,
        page: 2,
        pageEnd: 2,
        slide: 2,
        rowStart: 1,
        rowEnd: 1,
      });

      expect(result).toMatchObject({ delivery: "text", range: { kind: "page", from: 2, to: 2 } });
      expect(result.text?.startsWith("[page 2]\nPage 2 body")).toBe(true);
    }).pipe(Effect.provide(test.layer));
  });

  it.effect("reads the first sheet's rows when a spreadsheet also gets a page", () => {
    const test = fixture({ files: [workbook], inputModalities: ["text"] });

    return Effect.gen(function* () {
      const result = yield* ViewAssetLive({
        assetId: workbook.id,
        page: 1,
        rowStart: 1,
        rowEnd: 5,
      });

      expect(result).toMatchObject({
        delivery: "text",
        text: "[sheet Revenue]\nQuarter,Revenue\nQ1,1\nQ2,2\nQ3,3\nQ4,4",
        range: { kind: "sheet", from: 1, to: 1, rows: { from: 1, to: 5 } },
      });
    }).pipe(Effect.provide(test.layer));
  });

  it.effect("reads a sheet by its position when a spreadsheet gets only a page", () => {
    const test = fixture({ files: [workbook], inputModalities: ["text"] });

    return Effect.gen(function* () {
      const result = yield* ViewAssetLive({ assetId: workbook.id, page: 2 });

      expect(result).toMatchObject({ delivery: "text", range: { kind: "sheet", from: 2, to: 2 } });
      expect(result.text).toContain("[sheet Summary]");
    }).pipe(Effect.provide(test.layer));
  });

  it.effect("reads a document section despite filler page and slide values", () => {
    const test = fixture({ files: [sectioned], inputModalities: ["text"] });

    return Effect.gen(function* () {
      const byName = yield* ViewAssetLive({
        assetId: sectioned.id,
        section: "Risks",
        page: 1,
        pageEnd: 1,
        slide: 1,
      });
      const byPosition = yield* ViewAssetLive({ assetId: sectioned.id, page: 2 });

      expect(byName).toMatchObject({ delivery: "text", range: { kind: "section", from: 2 } });
      expect(byName.text).toContain("Supply delays.");
      expect(byPosition.range).toMatchObject({ kind: "section", from: 2, to: 2 });
    }).pipe(Effect.provide(test.layer));
  });

  it.effect("reads a presentation slide asked for as a page", () => {
    const test = fixture({ files: [deck], inputModalities: ["text"] });

    return Effect.gen(function* () {
      const result = yield* ViewAssetLive({ assetId: deck.id, page: 3 });

      expect(result).toMatchObject({ delivery: "text", range: { kind: "slide", from: 3, to: 3 } });
      expect(result.text).toContain("Launch in May.");
    }).pipe(Effect.provide(test.layer));
  });

  it.effect("names the dimension a file has when the request fits none of it", () => {
    const test = fixture({ files: [longPdf], inputModalities: ["text"] });

    return Effect.gen(function* () {
      const result = yield* ViewAssetLive({ assetId: longPdf.id, sheet: "Revenue" });

      expect(result).toMatchObject({
        delivery: "unsupported",
        note: "This file has pages, not sheets; pass page and pageEnd.",
      });
    }).pipe(Effect.provide(test.layer));
  });

  it.effect("keeps native delivery for a PDF of eight pages or fewer", () => {
    const shortPdf = { ...longPdf, id: "asset-short-pdf", pageCount: 6, parts: pageParts(6, 4000) };
    const test = fixture({ files: [shortPdf, longPdf], inputModalities: ["text", "pdf"] });

    return Effect.gen(function* () {
      const short = yield* ViewAssetLive({ assetId: shortPdf.id });
      const long = yield* ViewAssetLive({ assetId: longPdf.id });

      expect(short.delivery).toBe("native");
      expect(long.delivery).toBe("outline");
    }).pipe(Effect.provide(test.layer));
  });
});
