import { describe, expect, it } from "@effect/vitest";
import { CurrentUser } from "@reintersect/effect/services";
import { Effect, Layer, Order } from "effect";
import { CodingWorkspace } from "#services/codingWorkspace";
import { PageOutOfRangeError, PageRender } from "#services/pageRender";
import { VideoMedia } from "#services/videoMedia";
import { type AccessibleAssetPartRow, accessibleAssetLayer } from "#testFixtures/accessibleAsset";
import { CodingConversationContext } from "./context";
import { DownloadAssetLive } from "./downloadAsset";

const callerLayer = Layer.mergeAll(
  Layer.succeed(CurrentUser, { memberId: "member-1", orgId: "org-1", userId: "user-1" }),
  Layer.succeed(CodingConversationContext, { conversationId: "conversation-1" }),
);

const pageRenderLayer = (pageCount: number, rendered: Array<number>) =>
  Layer.succeed(PageRender, {
    ensurePageRender: ({ fileUploadId, page }: { fileUploadId: string; page: number }) =>
      page < pageCount
        ? Effect.sync(() => {
            rendered.push(page);

            return { bytes: new Uint8Array([page]), mediaType: "image/jpeg", width: 1, height: 1 };
          })
        : Effect.fail(new PageOutOfRangeError({ fileUploadId, page, message: "out of range" })),
  } as unknown as PageRender);

interface DownloadFixtureOptions {
  readonly memberId?: string;
  readonly fileName?: string;
  readonly fileSize?: number;
  readonly mimeType?: string;
  readonly sharedWithCaller?: boolean;
  readonly parts?: ReadonlyArray<AccessibleAssetPartRow>;
  readonly summaryShort?: string;
  readonly pageCount?: number | null;
}

const downloadFixture = ({
  memberId = "member-1",
  fileName = "Q3 report (final).pdf",
  fileSize = 3,
  mimeType = "application/pdf",
  sharedWithCaller = false,
  parts,
  summaryShort,
  pageCount,
}: DownloadFixtureOptions) => {
  const commands: Array<string> = [];
  const written: Array<{ readonly path: string; readonly content: Uint8Array }> = [];
  const assets = accessibleAssetLayer({
    files: [
      { id: "asset-1", fileName, mimeType, fileSize, memberId, parts, summaryShort, pageCount },
    ],
    sharedWithCaller,
  });
  const layer = Layer.mergeAll(
    callerLayer,
    assets.layer,
    Layer.succeed(VideoMedia, {} as never),
    Layer.succeed(CodingWorkspace, {
      filePath: ({ path }: { readonly path: string }) =>
        Effect.succeed({
          absolute: path,
          display: path,
          sandbox: {
            executeCommand: ({ command }: { readonly command: string }) =>
              Effect.sync(() => {
                commands.push(command);

                return { exitCode: 0, stdout: "", stderr: "" };
              }),
            writeFiles: (
              files: ReadonlyArray<{ readonly path: string; readonly content: Uint8Array }>,
            ) =>
              Effect.sync(() => {
                written.push(...files);
              }),
          },
        }),
    } as unknown as CodingWorkspace),
  );

  return { layer, commands, written };
};

describe("DownloadAssetLive", () => {
  it.scoped("writes the asset bytes under the default assets directory", () => {
    const test = downloadFixture({});

    return Effect.gen(function* () {
      const result = yield* DownloadAssetLive({ assetId: "asset-1" });

      expect(result).toStrictEqual({
        path: "/reintersect/sandbox/assets/asset-1-Q3_report_final_.pdf",
        bytes: 3,
        mediaCategory: "pdf",
      });
      expect(test.commands).toEqual(["mkdir -p -- '/reintersect/sandbox/assets'"]);
      expect(test.written).toEqual([
        {
          path: "/reintersect/sandbox/assets/asset-1-Q3_report_final_.pdf",
          content: new Uint8Array([1, 2, 3]),
        },
      ]);
    }).pipe(Effect.provide(test.layer));
  });

  it.scoped("writes to an explicit path", () => {
    const test = downloadFixture({});

    return Effect.gen(function* () {
      const result = yield* DownloadAssetLive({
        assetId: "asset-1",
        path: "/reintersect/sandbox/work/report.pdf",
      });

      expect(result.path).toBe("/reintersect/sandbox/work/report.pdf");
      expect(test.commands).toEqual(["mkdir -p -- '/reintersect/sandbox/work'"]);
    }).pipe(Effect.provide(test.layer));
  });

  it.scoped("downloads a chat attachment from a conversation shared with the caller", () => {
    const test = downloadFixture({ memberId: "member-2", sharedWithCaller: true });

    return Effect.gen(function* () {
      const result = yield* DownloadAssetLive({ assetId: "asset-1" });

      expect(result.bytes).toBe(3);
    }).pipe(Effect.provide(test.layer));
  });

  it.scoped("reports another member's attachment as ASSET_NOT_FOUND to a stranger", () => {
    const test = downloadFixture({ memberId: "member-2" });

    return Effect.gen(function* () {
      const error = yield* Effect.flip(DownloadAssetLive({ assetId: "asset-1" }));

      expect(error).toMatchObject({ _tag: "CodingActionableError", code: "ASSET_NOT_FOUND" });
      expect(test.written).toEqual([]);
    }).pipe(Effect.provide(test.layer));
  });

  it.scoped("rejects assets above the published file cap", () => {
    const test = downloadFixture({ fileSize: 251 * 1024 * 1024 });

    return Effect.gen(function* () {
      const error = yield* Effect.flip(DownloadAssetLive({ assetId: "asset-1" }));

      expect(error).toMatchObject({ code: "OUTPUT_LIMIT_EXCEEDED" });
      expect(test.written).toEqual([]);
    }).pipe(Effect.provide(test.layer));
  });

  it.scoped("reports the shared preview kind for the downloaded file", () => {
    const json = downloadFixture({ fileName: "config", mimeType: "application/json" });
    const workbook = downloadFixture({
      fileName: "forecast.xlsx",
      mimeType: "application/octet-stream",
    });

    return Effect.gen(function* () {
      const jsonResult = yield* DownloadAssetLive({ assetId: "asset-1" }).pipe(
        Effect.provide(json.layer),
      );
      const workbookResult = yield* DownloadAssetLive({ assetId: "asset-1" }).pipe(
        Effect.provide(workbook.layer),
      );

      expect(jsonResult.mediaCategory).toBe("text");
      expect(workbookResult.mediaCategory).toBe("spreadsheet");
    });
  });
});

describe("DownloadAssetLive sidecars", () => {
  const parts: ReadonlyArray<AccessibleAssetPartRow> = [
    { kind: "Page", index: 0, label: "1", text: "Revenue grew." },
    { kind: "Page", index: 1, label: "2", text: "Costs fell." },
  ];

  it.scoped("writes the extracted text beside the file with page markers and the summary", () => {
    const test = downloadFixture({ parts, summaryShort: "Quarterly results" });

    return Effect.gen(function* () {
      const result = yield* DownloadAssetLive({ assetId: "asset-1" });
      const sidecar = test.written.find(({ path }) => path.endsWith(".txt"));

      expect(result.textPath).toBe("/reintersect/sandbox/assets/asset-1-Q3_report_final_.pdf.txt");
      expect(result.pagePaths).toBeUndefined();
      expect(sidecar?.content).toBe(
        "# Q3 report (final).pdf: Quarterly results\n\n[page 1]\nRevenue grew.\n\n[page 2]\nCosts fell.\n",
      );
    }).pipe(Effect.provide(test.layer));
  });

  it.scoped("writes up to twelve zero-padded page images when withPages is set", () => {
    const test = downloadFixture({ parts, pageCount: 14 });
    const rendered: Array<number> = [];

    return Effect.gen(function* () {
      const result = yield* DownloadAssetLive({ assetId: "asset-1", withPages: true });
      const base = "/reintersect/sandbox/assets/asset-1-Q3_report_final_.pdf";

      expect([...rendered].sort(Order.number)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
      expect(result.pagePaths?.[0]).toBe(`${base}.pages/01.jpg`);
      expect(result.pagePaths?.at(-1)).toBe(`${base}.pages/12.jpg`);
      expect(test.commands).toEqual([`mkdir -p -- '/reintersect/sandbox/assets' '${base}.pages'`]);
      expect(test.written.find(({ path }) => path === `${base}.pages/03.jpg`)?.content).toEqual(
        new Uint8Array([2]),
      );
    }).pipe(Effect.provide(Layer.merge(test.layer, pageRenderLayer(14, rendered))));
  });

  it.scoped("stops at the document's last page when the page count is unknown", () => {
    const test = downloadFixture({ pageCount: null });
    const rendered: Array<number> = [];

    return Effect.gen(function* () {
      const result = yield* DownloadAssetLive({ assetId: "asset-1", withPages: true });

      expect(result.pagePaths).toHaveLength(3);
      expect(result.textPath).toBeUndefined();
    }).pipe(Effect.provide(Layer.merge(test.layer, pageRenderLayer(3, rendered))));
  });

  it.scoped("skips page images for files without rendered pages", () => {
    const test = downloadFixture({ fileName: "notes.txt", mimeType: "text/plain", parts });
    const rendered: Array<number> = [];

    return Effect.gen(function* () {
      const result = yield* DownloadAssetLive({ assetId: "asset-1", withPages: true });

      expect(rendered).toEqual([]);
      expect(result.pagePaths).toBeUndefined();
      expect(result.note).toBe(
        "This file type has no page images; the file was copied without them.",
      );
      expect(result.textPath).toBe("/reintersect/sandbox/assets/asset-1-notes.txt.txt");
    }).pipe(Effect.provide(Layer.merge(test.layer, pageRenderLayer(3, rendered))));
  });

  it.scoped("writes the text sidecar for a shared file this conversation never attached", () => {
    const test = downloadFixture({ memberId: "member-2", sharedWithCaller: true, parts });

    return Effect.gen(function* () {
      const result = yield* DownloadAssetLive({ assetId: "asset-1" });

      expect(result.textPath).toBeDefined();
    }).pipe(Effect.provide(test.layer));
  });

  it.scoped("says page images are unavailable when this runtime cannot render them", () => {
    const test = downloadFixture({ parts, pageCount: 3 });

    return Effect.gen(function* () {
      const result = yield* DownloadAssetLive({ assetId: "asset-1", withPages: true });

      expect(result.pagePaths).toBeUndefined();
      expect(result.note).toBe(
        "Page images are not available here; the file and its extracted text were copied without them.",
      );
      expect(result.textPath).toBeDefined();
    }).pipe(Effect.provide(test.layer));
  });

  it.scoped("adds no note when page images were not requested", () => {
    const test = downloadFixture({ pageCount: 3 });

    return Effect.gen(function* () {
      const result = yield* DownloadAssetLive({ assetId: "asset-1" });

      expect(result.note).toBeUndefined();
    }).pipe(Effect.provide(test.layer));
  });
});
