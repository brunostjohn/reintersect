import { describe, expect, it } from "@effect/vitest";
import { CurrentUser } from "@reintersect/effect/services";
import { Effect, Layer } from "effect";
import { CodingWorkspace } from "#services/codingWorkspace";
import { accessibleAssetLayer } from "#testFixtures/accessibleAsset";
import { CodingConversationContext } from "./context";
import { DownloadAssetLive, ListFilesLive, ReadFileLive } from "./fileHandlers";

const callerLayer = Layer.mergeAll(
  Layer.succeed(CurrentUser, { memberId: "member-1", orgId: "org-1", userId: "user-1" }),
  Layer.succeed(CodingConversationContext, { conversationId: "conversation-1" }),
);

describe("ListFilesLive", () => {
  it.scoped("returns a display directory with entries relative to it", () =>
    Effect.gen(function* () {
      const layer = Layer.succeed(CodingWorkspace, {
        filePath: () =>
          Effect.succeed({
            relative: "src",
            absolute: "/reintersect/sandbox/repositories/acme-widget/src",
            display: "/reintersect/sandbox/repositories/acme-widget/src",
            root: "/reintersect/sandbox/repositories/acme-widget",
            sandbox: {
              listFiles: () =>
                Effect.succeed({
                  entries: [
                    {
                      path: "/reintersect/sandbox/repositories/acme-widget/src/nested/index.ts",
                      name: "index.ts",
                      isDirectory: false,
                      isSymbolicLink: false,
                      size: 123,
                    },
                    {
                      path: "/reintersect/sandbox/repositories/acme-widget/README.md",
                      name: "README.md",
                      isDirectory: false,
                      isSymbolicLink: false,
                      size: 12,
                    },
                  ],
                  truncated: false,
                }),
            },
          }),
      } as unknown as CodingWorkspace).pipe(Layer.merge(callerLayer));
      const result = yield* ListFilesLive({ path: "src" }).pipe(Effect.provide(layer));

      expect(result.path).toBe("/reintersect/sandbox/repositories/acme-widget/src");
      expect(result.entries.map(({ path }) => path)).toEqual([
        "nested/index.ts",
        "/reintersect/sandbox/repositories/acme-widget/README.md",
      ]);
    }),
  );

  it.scoped("relativizes entries of a directory outside the sandbox workspace", () =>
    Effect.gen(function* () {
      const layer = Layer.succeed(CodingWorkspace, {
        filePath: () =>
          Effect.succeed({
            relative: "/tmp/results",
            absolute: "/tmp/results",
            display: "/tmp/results",
            root: "/reintersect/sandbox",
            sandbox: {
              listFiles: () =>
                Effect.succeed({
                  entries: [
                    {
                      path: "/tmp/results/nested/output.pdf",
                      name: "output.pdf",
                      isDirectory: false,
                      isSymbolicLink: false,
                      size: 123,
                    },
                  ],
                  truncated: false,
                }),
            },
          }),
      } as unknown as CodingWorkspace).pipe(Layer.merge(callerLayer));
      const result = yield* ListFilesLive({ path: "/tmp/results" }).pipe(Effect.provide(layer));

      expect(result.entries[0]?.path).toBe("nested/output.pdf");
    }),
  );

  it.scoped("requires an explicit override before disabling ignores and dependency pruning", () =>
    Effect.gen(function* () {
      const calls: Array<{ respectGitIgnore: boolean; prune: readonly string[] }> = [];
      const layer = Layer.succeed(CodingWorkspace, {
        filePath: () =>
          Effect.succeed({
            relative: ".",
            absolute: "/reintersect/sandbox",
            display: "/reintersect/sandbox",
            root: "/reintersect/sandbox",
            sandbox: {
              listFiles: (options: (typeof calls)[number]) =>
                Effect.sync(() => {
                  calls.push(options);
                  return { entries: [], truncated: false };
                }),
            },
          }),
      } as unknown as CodingWorkspace).pipe(Layer.merge(callerLayer));

      yield* ListFilesLive({}).pipe(Effect.provide(layer));
      yield* ListFilesLive({ includeIgnored: true }).pipe(Effect.provide(layer));
      expect(calls[0]?.respectGitIgnore).toBe(true);
      expect(calls[0]?.prune).toContain("node_modules");
      expect(calls[1]?.respectGitIgnore).toBe(false);
      expect(calls[1]?.prune).toEqual([]);
    }),
  );
});

describe("ReadFileLive", () => {
  it.scoped("returns the display path of the file it read", () =>
    Effect.gen(function* () {
      const layer = Layer.succeed(CodingWorkspace, {
        readFile: () =>
          Effect.succeed({
            content: "const a = 1;\n",
            display: "/reintersect/sandbox/repositories/acme-widget/src/index.ts",
            hash: "hash-1",
          }),
      } as unknown as CodingWorkspace).pipe(Layer.merge(callerLayer));
      const result = yield* ReadFileLive({ path: "src/index.ts" }).pipe(Effect.provide(layer));

      expect(result.path).toBe("/reintersect/sandbox/repositories/acme-widget/src/index.ts");
      expect(result.hash).toBe("hash-1");
    }),
  );
});

interface DownloadFixtureOptions {
  readonly memberId?: string;
  readonly fileSize?: number;
  readonly mimeType?: string;
  readonly sharedWithCaller?: boolean;
}

const downloadFixture = ({
  memberId = "member-1",
  fileSize = 3,
  mimeType = "application/pdf",
  sharedWithCaller = false,
}: DownloadFixtureOptions) => {
  const commands: Array<string> = [];
  const written: Array<{ readonly path: string; readonly content: Uint8Array }> = [];
  const assets = accessibleAssetLayer({
    files: [{ id: "asset-1", fileName: "Q3 report (final).pdf", mimeType, fileSize, memberId }],
    sharedWithCaller,
  });
  const layer = Layer.mergeAll(
    callerLayer,
    assets.layer,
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

  it.scoped("reports the shared asset kind for text-like MIME types", () => {
    const test = downloadFixture({ mimeType: "application/json" });

    return Effect.gen(function* () {
      const result = yield* DownloadAssetLive({ assetId: "asset-1" });

      expect(result.mediaCategory).toBe("text");
    }).pipe(Effect.provide(test.layer));
  });
});
