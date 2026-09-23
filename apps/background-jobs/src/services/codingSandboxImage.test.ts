import { Buffer } from "node:buffer";
import { describe, expect, it } from "@effect/vitest";
import manifest from "@reintersect/sandbox-image/manifest.json" with { type: "json" };
import { Option } from "effect";
import {
  BOOT_SCRIPT_PATH,
  decodeImageManifest,
  IMAGE_MANIFEST_PATH,
  SANDBOX_IMAGE_MANIFEST,
} from "./codingSandboxImage";

const base64 = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64");

describe("coding sandbox image manifest", () => {
  it("decodes the committed manifest into the workspace contract", () => {
    expect(SANDBOX_IMAGE_MANIFEST.schemaVersion).toBe(1);
    expect(SANDBOX_IMAGE_MANIFEST.tools).toStrictEqual({
      node: manifest.tools.node,
      pnpm: manifest.tools.pnpm,
      bun: manifest.tools.bun,
      uv: manifest.tools.uv,
      python: manifest.tools.python,
    });
    expect(SANDBOX_IMAGE_MANIFEST.fonts).toContain("Inter");
    expect(SANDBOX_IMAGE_MANIFEST.caddyPath).toBe(manifest.caddyPath);
    expect(SANDBOX_IMAGE_MANIFEST.runtime.previewCaddyfile).toBe(manifest.runtime.previewCaddyfile);
    expect(Object.keys(SANDBOX_IMAGE_MANIFEST.runtime)).not.toContain("screenshotRunner");
    expect(SANDBOX_IMAGE_MANIFEST.playwright).toStrictEqual({
      version: manifest.playwright.version,
      browsersPath: manifest.playwright.browsersPath,
      packagePath: manifest.playwright.packagePath,
      launchArgs: manifest.playwright.launchArgs,
    });
    expect(BOOT_SCRIPT_PATH).toBe("/opt/reintersect/boot.sh");
    expect(IMAGE_MANIFEST_PATH).toBe("/etc/reintersect/image.json");
  });

  it("requires the browser runtime and CDP keys", () => {
    const { cdp: _cdp, ...withoutCdp } = manifest;
    const { browserDaemon: _daemon, ...runtimeWithoutDaemon } = manifest.runtime;
    const { browserClient: _client, ...runtimeWithoutClient } = manifest.runtime;

    expect(SANDBOX_IMAGE_MANIFEST.runtime.browserDaemon).toBe(manifest.runtime.browserDaemon);
    expect(SANDBOX_IMAGE_MANIFEST.runtime.browserClient).toBe(manifest.runtime.browserClient);
    expect(SANDBOX_IMAGE_MANIFEST.cdp).toStrictEqual(manifest.cdp);
    expect(decodeImageManifest(base64(withoutCdp))).toStrictEqual(Option.none());
    expect(
      decodeImageManifest(base64({ ...manifest, runtime: runtimeWithoutDaemon })),
    ).toStrictEqual(Option.none());
    expect(
      decodeImageManifest(base64({ ...manifest, runtime: runtimeWithoutClient })),
    ).toStrictEqual(Option.none());
  });

  it("reads a base64 probe line and rejects one without playwright metadata", () => {
    expect(decodeImageManifest(base64(manifest))).toStrictEqual(
      Option.some(SANDBOX_IMAGE_MANIFEST),
    );

    const { playwright: _playwright, ...withoutPlaywright } = manifest;
    const { previewCaddyfile: _previewCaddyfile, ...runtimeWithoutGateway } = manifest.runtime;

    expect(decodeImageManifest(base64(withoutPlaywright))).toStrictEqual(Option.none());
    expect(
      decodeImageManifest(base64({ ...manifest, runtime: runtimeWithoutGateway })),
    ).toStrictEqual(Option.none());
    expect(decodeImageManifest(base64("not json"))).toStrictEqual(Option.none());
    expect(decodeImageManifest("not base64")).toStrictEqual(Option.none());
  });
});
