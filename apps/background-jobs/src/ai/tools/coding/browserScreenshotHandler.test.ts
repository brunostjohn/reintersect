import type { VercelSandboxCommandOptions } from "@reintersect/effect/services";
import { Buffer } from "node:buffer";
import { describe, expect, it } from "@effect/vitest";
import { ConfigProvider, Effect, Layer } from "effect";
import { SANDBOX_IMAGE_MANIFEST } from "#services/codingSandboxImage";
import { CodingWorkspace } from "#services/codingWorkspace";
import { publishFixture } from "#testFixtures/publish";
import { BrowserScreenshotLive, browserScreenshotModelOutput } from "./browserScreenshotHandler";

const SHOTS = "/reintersect/sandbox/.reintersect/browser/screenshots";

const fixture = () => {
  const commands: Array<VercelSandboxCommandOptions> = [];
  const reads: Array<string> = [];
  const wrapper = {
    runCommand: (options: VercelSandboxCommandOptions) =>
      Effect.sync(() => {
        commands.push(options);
        const { params } = JSON.parse(
          Buffer.from(options.args?.[2] ?? "", "base64").toString("utf8"),
        );

        return {
          commandId: "client",
          exitCode: 0,
          output: "",
          stderr: "",
          stdout: JSON.stringify({
            id: "request",
            ok: true,
            result: {
              path: `${SHOTS}/${params.fileName}`,
              modelPath: `${SHOTS}/model-${params.fileName}`,
              width: 2560,
              height: 1600,
              bytes: 4,
            },
          }),
        };
      }),
  };
  const image = {
    ...SANDBOX_IMAGE_MANIFEST,
    runtime: {
      previewCaddyfile: "/caddy",
      browserDaemon: "/opt/reintersect/runtime/browser-daemon.mjs",
      browserClient: "/opt/reintersect/runtime/browser-client.mjs",
    },
  };
  const publish = publishFixture();
  const layer = Layer.merge(
    publish.layer,
    Layer.succeed(CodingWorkspace, {
      sandbox: () => Effect.succeed({ row: { id: "sandbox-row" }, wrapper, image }),
      filePath: ({ path }: { readonly path: string }) =>
        Effect.succeed({
          absolute: path,
          display: path,
          sandbox: {
            executeCommand: () => Effect.succeed({ exitCode: 0, stdout: "4" }),
            readBinaryFile: ({ path: read }: { readonly path: string }) =>
              Effect.sync(() => {
                reads.push(read);

                return new Uint8Array([137, 80, 78, 71]);
              }),
          },
        }),
    } as unknown as CodingWorkspace),
  ).pipe(
    Layer.provideMerge(
      Layer.setConfigProvider(ConfigProvider.fromMap(new Map([["PREVIEW_PROXY_ROOT", ""]]))),
    ),
  );
  const request = () =>
    JSON.parse(Buffer.from(commands[0]?.args?.[2] ?? "", "base64").toString("utf8"));

  return { layer, commands, reads, request, publish };
};

describe("BrowserScreenshot", () => {
  it.scoped("captures under a generated name and publishes it as one image attachment", () => {
    const test = fixture();

    return Effect.gen(function* () {
      const result = yield* BrowserScreenshotLive({ fullPage: true });

      const { op, params } = test.request();
      expect(op).toBe("screenshot");
      expect(params.fileName).toMatch(/^browser-[a-z0-9]+\.png$/u);
      expect(params.fullPage).toBe(true);
      expect(result.files).toHaveLength(1);
      expect(result.files[0]).toMatchObject({
        name: "screenshot",
        fileName: params.fileName,
        mimeType: "image/png",
        fileSize: 4,
      });
      expect(result).toMatchObject({ width: 2560, height: 1600 });
      expect(result.modelPath).toBe(`${SHOTS}/model-${params.fileName}`);
      expect(test.publish.events).toStrictEqual([
        {
          name: "agent_files_published",
          properties: expect.objectContaining({ attachment_count: 1, image_count: 1 }),
        },
      ]);
    }).pipe(Effect.provide(test.layer));
  });

  it.scoped("names a jpeg element capture after its description", () => {
    const test = fixture();

    return Effect.gen(function* () {
      const result = yield* BrowserScreenshotLive({
        ref: "e4",
        element: "Pricing card",
        type: "jpeg",
      });

      expect(test.request().params).toMatchObject({ ref: "e4", type: "jpeg" });
      expect(test.request().params.fileName).toMatch(/\.jpg$/u);
      expect(result.files[0]).toMatchObject({ name: "Pricing card", mimeType: "image/jpeg" });
    }).pipe(Effect.provide(test.layer));
  });

  it.scoped("shows the model the downscaled copy when it accepts images", () => {
    const test = fixture();

    return Effect.gen(function* () {
      const output = yield* BrowserScreenshotLive({});
      const native = yield* browserScreenshotModelOutput({ output, inputModalities: ["image"] });
      const plain = yield* browserScreenshotModelOutput({ output, inputModalities: [] });

      expect(native.type).toBe("content");
      expect(test.reads.at(-1)).toBe(output.modelPath);
      expect(JSON.stringify(native)).toContain('"mediaType":"image/png"');
      expect(plain.type).toBe("json");
    }).pipe(Effect.provide(test.layer));
  });
});
