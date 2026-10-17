import { FileSystem, Path } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { REINTERSECT_APP_ICON_MAX_BYTES } from "@reintersect/api/apps";
import { createReintersectApp } from "@reintersect/sdk/app";
import { Effect, Layer } from "effect";
import { appIconFindings } from "#cli/checks/appIcon";
import { checkedApp, codes } from "./support";

const PROJECT = {
  root: "/project",
  entry: "/project/src/app.tsx",
  buildDirectory: "/project/.reintersect/build",
  devDirectory: "/project/.reintersect/dev",
};

const PNG = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]);

const WEBP = Uint8Array.from([
  ...new TextEncoder().encode("RIFF"),
  0x24,
  0x00,
  0x00,
  0x00,
  ...new TextEncoder().encode("WEBPVP8 "),
]);

const FILES = new Map<string, Uint8Array>([
  ["/project/icon.png", PNG],
  ["/project/assets/icon.webp", WEBP],
  ["/project/empty.png", new Uint8Array()],
  ["/project/huge.png", new Uint8Array(REINTERSECT_APP_ICON_MAX_BYTES + 1).fill(0x89)],
  ["/project/icon.svg.png", new TextEncoder().encode("<svg/>")],
]);

const ProjectFilesLive = Layer.merge(
  FileSystem.layerNoop({
    exists: (path) => Effect.succeed(FILES.has(path)),
    readFile: (path) => Effect.succeed(FILES.get(path) ?? new Uint8Array()),
  }),
  Path.layer,
);

const findingsFor = (icon: `${string}.png` | `${string}.webp` | undefined) =>
  appIconFindings({
    app: checkedApp(createReintersectApp({ name: "Iconic", icon })),
    project: PROJECT,
  });

describe("appIconFindings", () => {
  it.effect("accepts PNG and WebP icons and apps without one", () =>
    Effect.gen(function* () {
      const findings = yield* Effect.all([
        findingsFor("./icon.png"),
        findingsFor("assets/icon.webp"),
        findingsFor(undefined),
      ]);

      expect(findings).toEqual([[], [], []]);
    }).pipe(Effect.provide(ProjectFilesLive)),
  );

  it.effect("reports a missing, empty, oversized or non-image icon file", () =>
    Effect.gen(function* () {
      const findings = yield* Effect.forEach(
        ["./missing.png", "./empty.png", "./huge.png", "./icon.svg.png"] as const,
        findingsFor,
      );

      expect(findings.map(codes)).toEqual([
        ["app-icon-missing"],
        ["app-icon-empty"],
        ["app-icon-too-large"],
        ["app-icon-unsupported-type"],
      ]);
      expect(findings[0]?.[0]).toMatchObject({
        severity: "error",
        message: expect.stringContaining("missing.png"),
        file: "src/app.tsx",
      });
    }).pipe(Effect.provide(ProjectFilesLive)),
  );
});
