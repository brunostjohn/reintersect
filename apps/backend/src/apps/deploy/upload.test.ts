import type { PutAppScriptOptions } from "@reintersect/effect/services";
import { FileSystem } from "@effect/platform";
import { NodeContext } from "@effect/platform-node";
import { describe, expect, it } from "@effect/vitest";
import { CurrentReintersectAppDeveloper } from "@reintersect/api/apps";
import {
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { AppRuntime, appRuntimeSettings } from "@reintersect/effect/services";
import { AppSecretsEncryptionTestLayer } from "@reintersect/effect/test";
import { Cause, Effect, Exit, Layer, Option } from "effect";
import { vi } from "vitest";
import { RegistryTestLayer, testManifest } from "#apps/registry/testFixtures";
import { BUNDLE, recordingCloudflare, seedHostedApp } from "#apps/runtime/testFixtures";
import { deployAppVersion } from "./upload";

vi.mock("#services/index", async () => {
  const { Context: MockContext } = await import("effect");

  return {
    BetterAuth: MockContext.GenericTag("@reintersect/backend/services/betterAuth/BetterAuth"),
  };
});

const OWNER = {
  kind: "member",
  memberId: BRUNO_MEMBER_ID,
  userId: BRUNO_USER_ID,
  workspaceId: REINTERSECT_ORG_ID,
} as const;

const uploadTestLayer = (scripts: Array<PutAppScriptOptions>) =>
  Layer.mergeAll(
    AppRuntime.DefaultWithoutDependencies.pipe(
      Layer.provide(Layer.merge(recordingCloudflare(scripts), AppSecretsEncryptionTestLayer)),
      Layer.provideMerge(RegistryTestLayer),
    ),
    NodeContext.layer,
  );

describe("deployAppVersion", () => {
  it.scopedLive("releases a member's hosted dev app under its dev slug", () => {
    const scripts: Array<PutAppScriptOptions> = [];

    return Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const db = yield* PrismaService;

      const { root } = yield* appRuntimeSettings;
      const devApp = yield* seedHostedApp("launchpad-0f0f0f");
      const otherApp = yield* seedHostedApp("orbit");
      const bundlePath = yield* fs.makeTempFileScoped({ suffix: ".mjs" });

      yield* fs.writeFile(bundlePath, BUNDLE);

      const manifest = testManifest({
        slug: "launchpad",
        hosting: "reintersect",
        endpoint: undefined,
        mcp: { url: `https://launchpad.${root}/mcp`, auth: "reintersect" },
      });
      const deploy = (appId: string) =>
        Effect.exit(
          deployAppVersion({
            appId,
            manifest,
            target: "preview",
            compatDate: "2026-10-01",
            bundlePath,
          }).pipe(Effect.provideService(CurrentReintersectAppDeveloper, OWNER)),
        );

      const released = yield* deploy(devApp.id);
      const mismatched = yield* deploy(otherApp.id);
      const stored = yield* db.appVersion.findFirst({
        where: { appId: devApp.id, status: "Preview" },
        orderBy: { number: "desc" },
        select: { manifest: true },
      });

      expect(Exit.isSuccess(released)).toBe(true);
      expect(stored?.manifest).toMatchObject({
        slug: "launchpad-0f0f0f",
        mcp: { url: `https://launchpad-0f0f0f.${root}/mcp` },
      });
      expect(
        Exit.isFailure(mismatched)
          ? Option.getOrUndefined(Cause.failureOption(mismatched.cause))
          : undefined,
      ).toMatchObject({ reason: "slug-mismatch" });
    }).pipe(Effect.provide(uploadTestLayer(scripts)));
  });
});
