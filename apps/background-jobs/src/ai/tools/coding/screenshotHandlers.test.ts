import type { VercelSandboxCommandOptions } from "@reintersect/effect/services";
import { describe, expect, it } from "@effect/vitest";
import { Effect, Layer } from "effect";
import { SANDBOX_IMAGE_MANIFEST } from "#services/codingSandboxImage";
import { CodingWorkspace } from "#services/codingWorkspace";
import { publishFixture } from "#testFixtures/publish";
import { CaptureScreenshotLive } from "./screenshotHandlers";

const PREVIEW_ROW = { id: "preview-1", sandboxId: "sandbox-row", port: 5173, protocol: "http" };

interface FixtureOptions {
  readonly exitCode?: number;
  readonly stderr?: string;
  readonly preview?: typeof PREVIEW_ROW | null;
  readonly captured?: unknown;
}

const capturedResult = (outputDir: string) => ({
  files: [
    { name: "empty", path: `${outputDir}/01-empty.png` },
    { name: "open", path: `${outputDir}/02-open.png` },
  ],
  consoleErrors: ["Failed to load resource"],
  finalUrl: "http://127.0.0.1:5173/dashboard",
});

const fixture = (options: FixtureOptions = {}) => {
  const writes: Array<{ path: string; content: string }> = [];
  const runs: Array<VercelSandboxCommandOptions> = [];
  const shell: Array<string> = [];
  const publishedPaths: Array<string> = [];
  const wrapper = {
    writeFile: (file: { path: string; content: string }) =>
      Effect.sync(() => {
        writes.push(file);
      }),
    runCommand: (command: VercelSandboxCommandOptions) =>
      Effect.sync(() => {
        runs.push(command);

        return {
          commandId: "screenshot",
          exitCode: options.exitCode ?? 0,
          output: "",
          stderr: options.stderr ?? "",
          stdout: "",
        };
      }),
    executeCommand: ({ command }: { readonly command: string }) =>
      Effect.sync(() => {
        shell.push(command);

        return { commandId: "cleanup", exitCode: 0, output: "", stderr: "", stdout: "" };
      }),
    readFile: () =>
      Effect.sync(() => {
        const outputDir = writes[0]?.path.replace(/-spec\.json$/u, "") ?? "";

        return JSON.stringify(options.captured ?? capturedResult(outputDir));
      }),
  };
  const publish = publishFixture({
    prisma: {
      memberAgentConversationCodingPreview: {
        findFirst: () =>
          Effect.succeed(options.preview === undefined ? PREVIEW_ROW : options.preview),
      },
    },
  });
  const layer = Layer.merge(
    publish.layer,
    Layer.succeed(CodingWorkspace, {
      sandbox: () =>
        Effect.succeed({ row: { id: "sandbox-row" }, wrapper, image: SANDBOX_IMAGE_MANIFEST }),
      filePath: ({ path }: { readonly path: string }) =>
        Effect.sync(() => {
          publishedPaths.push(path);

          return {
            absolute: path,
            sandbox: {
              executeCommand: () => Effect.succeed({ exitCode: 0, stdout: "4" }),
              readBinaryFile: () => Effect.succeed(new Uint8Array([137, 80, 78, 71])),
            },
          };
        }),
    } as unknown as CodingWorkspace),
  );

  return { layer, writes, runs, shell, publishedPaths };
};

const previewInput = {
  path: "/dashboard",
  previewId: "preview-1",
  steps: [{ screenshot: { name: "empty" } }, { click: "#open" }, { screenshot: { name: "open" } }],
};

describe("CaptureScreenshot", () => {
  it.scoped("writes a loopback capture plan next to the output directory", () => {
    const test = fixture();

    return Effect.gen(function* () {
      yield* CaptureScreenshotLive(previewInput);

      const spec = JSON.parse(test.writes[0]?.content ?? "{}");
      expect(test.writes[0]?.path).toMatch(/^\/tmp\/reintersect-shots-.+-spec\.json$/u);
      expect(spec.target).toBe("http://127.0.0.1:5173/dashboard");
      expect(spec.steps).toStrictEqual([
        { screenshot: { name: "empty", path: `${spec.outputDir}/01-empty.png` } },
        { click: "#open" },
        { screenshot: { name: "open", path: `${spec.outputDir}/02-open.png` } },
      ]);
    }).pipe(Effect.provide(test.layer));
  });

  it.scoped("runs the baked runner from /tmp with the image browser path", () => {
    const test = fixture();

    return Effect.gen(function* () {
      yield* CaptureScreenshotLive(previewInput);

      expect(test.runs[0]).toStrictEqual({
        command: "node",
        args: [SANDBOX_IMAGE_MANIFEST.runtime.screenshotRunner, test.writes[0]?.path],
        cwd: "/tmp",
        environment: {
          PLAYWRIGHT_BROWSERS_PATH: SANDBOX_IMAGE_MANIFEST.playwright.browsersPath,
        },
        timeoutMs: 60_000,
      });
    }).pipe(Effect.provide(test.layer));
  });

  it.scoped("publishes every captured PNG and returns its name beside the attachment", () => {
    const test = fixture();

    return Effect.gen(function* () {
      const result = yield* CaptureScreenshotLive(previewInput);

      const outputDir = test.writes[0]?.path.replace(/-spec\.json$/u, "");
      expect(test.publishedPaths).toStrictEqual([
        `${outputDir}/01-empty.png`,
        `${outputDir}/02-open.png`,
      ]);
      expect(result.files.map((file) => file.name)).toStrictEqual(["empty", "open"]);
      expect(result.files[0]).toMatchObject({ fileName: "01-empty.png", mimeType: "image/png" });
      expect(result.consoleErrors).toStrictEqual(["Failed to load resource"]);
      expect(result.finalUrl).toBe("http://127.0.0.1:5173/dashboard");
    }).pipe(Effect.provide(test.layer));
  });

  it.scoped("reports a preview the conversation does not own", () => {
    const test = fixture({ preview: null });

    return Effect.gen(function* () {
      const error = yield* CaptureScreenshotLive(previewInput).pipe(Effect.flip);

      expect(error).toMatchObject({ code: "PREVIEW_NOT_FOUND" });
      expect(test.runs).toStrictEqual([]);
    }).pipe(Effect.provide(test.layer));
  });

  it.scoped("turns a refused connection into recovery the agent can act on", () => {
    const test = fixture({
      exitCode: 1,
      stderr: "page.goto: net::ERR_CONNECTION_REFUSED at http://127.0.0.1:5173/",
    });

    return Effect.gen(function* () {
      const error = yield* CaptureScreenshotLive(previewInput).pipe(Effect.flip);

      expect(error).toMatchObject({
        code: "SCREENSHOT_FAILED",
        message: "The browser could not complete the capture.",
        suggestedRecovery: "Nothing listens on that port; check the app command output and retry.",
        context: expect.stringContaining("ERR_CONNECTION_REFUSED"),
      });
    }).pipe(Effect.provide(test.layer));
  });

  it.scoped("raises the timeout hint and clears the output directory after a failure", () => {
    const test = fixture({ exitCode: 1, stderr: "Timeout 30000ms exceeded." });

    return Effect.gen(function* () {
      const error = yield* CaptureScreenshotLive(previewInput).pipe(Effect.flip);

      const outputDir = test.writes[0]?.path.replace(/-spec\.json$/u, "");
      expect(error).toMatchObject({
        suggestedRecovery: "Raise timeoutMs or wait for the server to finish starting.",
      });
      expect(test.shell.at(-1)).toBe(`rm -rf -- '${outputDir}' '${outputDir}-spec.json'`);
    }).pipe(Effect.provide(test.layer));
  });
});
