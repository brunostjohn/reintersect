import type { ReintersectAppDeveloperPrincipal } from "@reintersect/api/apps";
import { FileSystem } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import {
  CurrentReintersectAppDeveloper,
  REINTERSECT_APP_ICON_MAX_BYTES,
} from "@reintersect/api/apps";
import { REINTERSECT_ORG_ID } from "@reintersect/database";
import { S3Test, S3TestLayer } from "@reintersect/effect/test";
import { Cause, Effect, Exit, Layer, Option } from "effect";
import { uploadAppCodeIcon } from "./codeIcon";
import { isAppCodeIconKeyOf } from "./codeIconKey";
import { ADMIN, MEMBER, OWNER, RegistryTestLayer, seedRegistryApp } from "./testFixtures";

const PNG = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x01]);

const ICON_FILES = new Map<string, Uint8Array>([
  ["/uploads/icon.png", PNG],
  ["/uploads/empty.png", new Uint8Array()],
  ["/uploads/huge.png", new Uint8Array(REINTERSECT_APP_ICON_MAX_BYTES + 1).fill(0x89)],
  ["/uploads/icon.svg", new TextEncoder().encode("<svg xmlns='http://www.w3.org/2000/svg'/>")],
]);

const IconFilesLive = FileSystem.layerNoop({
  readFile: (path) => Effect.succeed(ICON_FILES.get(path) ?? new Uint8Array()),
});

const CodeIconTestLayer = Layer.mergeAll(RegistryTestLayer, S3TestLayer);

const asMember = (member: typeof OWNER): ReintersectAppDeveloperPrincipal => ({
  kind: "member",
  memberId: member.memberId,
  userId: member.userId,
  workspaceId: REINTERSECT_ORG_ID,
});

const asAgent = (member: typeof OWNER): ReintersectAppDeveloperPrincipal => ({
  kind: "agent",
  memberId: member.memberId,
  userId: member.userId,
  workspaceId: REINTERSECT_ORG_ID,
  conversationId: "conversation_1",
});

const asDeploy = (appId: string): ReintersectAppDeveloperPrincipal => ({
  kind: "deploy",
  appId,
  workspaceId: REINTERSECT_ORG_ID,
  repository: "acme/deploys",
  ref: "refs/pull/7/merge",
  sha: "0123456789abcdef0123456789abcdef01234567",
  previewOnly: true,
});

interface UploadAsOptions {
  readonly appId: string;
  readonly iconPath: string;
  readonly developer: ReintersectAppDeveloperPrincipal;
}

const uploadAs = ({ appId, iconPath, developer }: UploadAsOptions) =>
  Effect.exit(
    uploadAppCodeIcon({ appId, iconPath }).pipe(
      Effect.provideService(CurrentReintersectAppDeveloper, developer),
      Effect.provide(IconFilesLive),
    ),
  );

const failureOf = <A, E>(exit: Exit.Exit<A, E>) =>
  Exit.isFailure(exit) ? Option.getOrUndefined(Cause.failureOption(exit.cause)) : undefined;

describe("uploadAppCodeIcon", () => {
  it.effect(
    "stores the icon under a content key for the app and repeats it for the same bytes",
    () =>
      Effect.gen(function* () {
        const s3 = yield* S3Test;

        const app = yield* seedRegistryApp();
        const first = yield* uploadAs({
          appId: app.id,
          iconPath: "/uploads/icon.png",
          developer: asMember(OWNER),
        });
        const again = yield* uploadAs({
          appId: app.id,
          iconPath: "/uploads/icon.png",
          developer: asMember(ADMIN),
        });
        const uploaded = yield* s3.getUploadedFiles;

        expect(Exit.isSuccess(first)).toBe(true);
        expect(again).toStrictEqual(first);

        const assetId = Exit.isSuccess(first) ? first.value.assetId : "";

        expect(isAppCodeIconKeyOf(app.id)(assetId)).toBe(true);
        expect(assetId).toMatch(new RegExp(`^appIcons/${app.id}/code/[0-9a-f]{64}\\.png$`));
        expect(uploaded.map(({ key, contentType }) => [key, contentType])).toEqual([
          [assetId, "image/png"],
          [assetId, "image/png"],
        ]);
      }).pipe(Effect.provide(CodeIconTestLayer)),
  );

  it.effect("lets agents and deploy tokens upload only for apps they may deploy", () =>
    Effect.gen(function* () {
      const s3 = yield* S3Test;

      const owned = yield* seedRegistryApp();
      const other = yield* seedRegistryApp({ slug: "acme-other", ownerMemberId: ADMIN.memberId });
      const agent = yield* uploadAs({
        appId: owned.id,
        iconPath: "/uploads/icon.png",
        developer: asAgent(OWNER),
      });
      const foreignAgent = yield* uploadAs({
        appId: other.id,
        iconPath: "/uploads/icon.png",
        developer: asAgent(OWNER),
      });
      const deploy = yield* uploadAs({
        appId: owned.id,
        iconPath: "/uploads/icon.png",
        developer: asDeploy(owned.id),
      });
      const foreignDeploy = yield* uploadAs({
        appId: other.id,
        iconPath: "/uploads/icon.png",
        developer: asDeploy(owned.id),
      });
      const member = yield* uploadAs({
        appId: owned.id,
        iconPath: "/uploads/icon.png",
        developer: asMember(MEMBER),
      });

      expect(Exit.isSuccess(agent)).toBe(true);
      expect(Exit.isSuccess(deploy)).toBe(true);
      expect(failureOf(foreignAgent)).toMatchObject({ _tag: "ReintersectAppNotFoundError" });
      expect(failureOf(foreignDeploy)).toMatchObject({ _tag: "ReintersectAppNotFoundError" });
      expect(failureOf(member)).toMatchObject({ _tag: "ReintersectAppNotFoundError" });
      expect(yield* s3.getUploadedFiles).toHaveLength(2);
    }).pipe(Effect.provide(CodeIconTestLayer)),
  );

  it.effect("rejects empty, oversized and non-image files before storing anything", () =>
    Effect.gen(function* () {
      const s3 = yield* S3Test;

      const app = yield* seedRegistryApp();
      const reasons = yield* Effect.forEach(
        ["/uploads/empty.png", "/uploads/huge.png", "/uploads/icon.svg"],
        (iconPath) =>
          uploadAs({ appId: app.id, iconPath, developer: asMember(OWNER) }).pipe(
            Effect.map((exit) => failureOf(exit)),
          ),
      );

      expect(reasons).toMatchObject([
        { _tag: "ReintersectAppIconInvalidError", reason: "empty" },
        { _tag: "ReintersectAppIconInvalidError", reason: "too-large" },
        { _tag: "ReintersectAppIconInvalidError", reason: "unsupported-type" },
      ]);
      expect(yield* s3.getUploadedFiles).toEqual([]);
    }).pipe(Effect.provide(CodeIconTestLayer)),
  );
});
