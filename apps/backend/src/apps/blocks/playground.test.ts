import { Headers } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { BRUNO_MEMBER_ID, PrismaService } from "@reintersect/database";
import { Effect, Ref } from "effect";
import { actingAs, MEMBER, OWNER, seedRegistryInstall } from "#apps/registry/testFixtures";
import { IntegrationBlocksRPCLive } from "./handlers";
import { IntegrationBlocksRPC } from "./rpc";
import {
  BLOCK_TYPE,
  BlocksTestLayer,
  blocksManifest,
  FakeApp,
  insertAs,
  seedBlocksApp,
} from "./testFixtures";

type Actor = typeof OWNER;

const previewHandler = IntegrationBlocksRPC.accessHandler("PreviewIntegrationBlock").pipe(
  Effect.provide(IntegrationBlocksRPCLive),
);

const readHandler = IntegrationBlocksRPC.accessHandler("ReadIntegrationBlockPreview").pipe(
  Effect.provide(IntegrationBlocksRPCLive),
);

const dispatchHandler = IntegrationBlocksRPC.accessHandler("DispatchIntegrationBlockAction").pipe(
  Effect.provide(IntegrationBlocksRPCLive),
);

const matchHandler = IntegrationBlocksRPC.accessHandler("MatchIntegrationReferenceUrl").pipe(
  Effect.provide(IntegrationBlocksRPCLive),
);

const previewAs = (actor: Actor, installId: string) =>
  Effect.flatMap(previewHandler.pipe(Effect.provide(actingAs(actor))), (preview) =>
    preview({ installId, blockType: BLOCK_TYPE, props: { question: "Ship it?" } }, Headers.empty),
  );

const readAs = (actor: Actor, blockId: string) =>
  Effect.flatMap(readHandler.pipe(Effect.provide(actingAs(actor))), (read) =>
    read({ blockId }, Headers.empty),
  );

const dispatchAs = (actor: Actor, blockId: string) =>
  Effect.flatMap(dispatchHandler.pipe(Effect.provide(actingAs(actor))), (dispatch) =>
    dispatch({ blockId, revision: 0, ref: "a0" }, Headers.empty),
  );

const matchAs = (actor: Actor, installId: string, url: string) =>
  Effect.flatMap(matchHandler.pipe(Effect.provide(actingAs(actor))), (match) =>
    match({ installId, url }, Headers.empty),
  );

const seedDevInstall = Effect.fn("test.seedPlaygroundDevInstall")(function* (
  manifest = blocksManifest(),
) {
  const db = yield* PrismaService;

  const { appId, installId: workspaceInstallId } = yield* seedBlocksApp(manifest);
  const version = yield* db.appVersion.findFirstOrThrow({ where: { appId } });
  const install = yield* seedRegistryInstall({
    appId,
    versionId: version.id,
    kind: "DevMember",
    scopes: manifest.scopes,
  });

  return { appId, devInstallId: install.id, workspaceInstallId };
});

describe("PreviewIntegrationBlock", () => {
  it.effect(
    "renders any block type through the member's dev install without placing it anywhere",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const fake = yield* FakeApp;

        const manifest = blocksManifest();
        const { devInstallId } = yield* seedDevInstall(
          blocksManifest({
            blocks: manifest.blocks.map((block) => ({ ...block, insertable: false })),
          }),
        );
        const preview = yield* previewAs(OWNER, devInstallId);
        const stored = yield* db.integrationBlock.findUniqueOrThrow({
          where: { id: preview.blockId },
        });

        expect(preview).toMatchObject({ revision: 0, final: false, summary: "Ship it? open" });
        expect(preview.treeText).toContain("Status open");
        expect(preview.audienceSlots.map(({ slot }) => slot)).toEqual(["slot_0"]);
        expect(stored).toMatchObject({
          postId: null,
          commentId: null,
          messageId: null,
          teamId: null,
          installId: devInstallId,
          createdByMemberId: BRUNO_MEMBER_ID,
        });
        expect(yield* Ref.get(fake.calls)).toMatchObject([
          { type: "block.insert", installId: devInstallId, data: { type: BLOCK_TYPE, target: {} } },
        ]);
      }).pipe(Effect.provide(BlocksTestLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "refuses workspace installs and other members' dev installs",
    () =>
      Effect.gen(function* () {
        const { devInstallId, workspaceInstallId } = yield* seedDevInstall();

        const workspace = yield* previewAs(OWNER, workspaceInstallId).pipe(Effect.flip);
        const foreign = yield* previewAs(MEMBER, devInstallId).pipe(Effect.flip);

        expect(workspace).toMatchObject({ _tag: "IntegrationBlockInstallNotFoundError" });
        expect(foreign).toMatchObject({ _tag: "IntegrationBlockInstallNotFoundError" });
      }).pipe(Effect.provide(BlocksTestLayer)),
    { timeout: 60_000 },
  );
});

describe("ReadIntegrationBlockPreview", () => {
  it.effect(
    "returns the stored render to its creator and hides previews from other members",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const { devInstallId } = yield* seedDevInstall();
        const preview = yield* previewAs(OWNER, devInstallId);

        yield* db.integrationBlock.update({
          where: { id: preview.blockId },
          data: { final: true, treeText: "Status decided", revision: 1 },
        });

        const refreshed = yield* readAs(OWNER, preview.blockId);
        const foreign = yield* readAs(MEMBER, preview.blockId).pipe(Effect.flip);

        expect(refreshed).toMatchObject({ revision: 1, final: true, treeText: "Status decided" });
        expect(refreshed.tree).toEqual(preview.tree);
        expect(foreign).toMatchObject({ _tag: "IntegrationBlockNotFoundError" });
      }).pipe(Effect.provide(BlocksTestLayer)),
    { timeout: 60_000 },
  );
});

describe("DispatchIntegrationBlockAction on pending blocks", () => {
  it.effect(
    "runs actions on the creator's own dev-install preview",
    () =>
      Effect.gen(function* () {
        const { devInstallId } = yield* seedDevInstall();
        const preview = yield* previewAs(OWNER, devInstallId);

        const outcome = yield* dispatchAs(OWNER, preview.blockId);
        const refreshed = yield* readAs(OWNER, preview.blockId);

        expect(outcome).toMatchObject({ status: "completed" });
        expect(refreshed.treeText).toContain("Status decided");
      }).pipe(Effect.provide(BlocksTestLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "refuses another member's preview and pending blocks on workspace installs",
    () =>
      Effect.gen(function* () {
        const fake = yield* FakeApp;

        const { devInstallId, workspaceInstallId } = yield* seedDevInstall();
        const preview = yield* previewAs(OWNER, devInstallId);
        const pending = yield* insertAs(MEMBER, workspaceInstallId);

        const foreign = yield* dispatchAs(MEMBER, preview.blockId);
        const workspace = yield* dispatchAs(MEMBER, pending.attrs.blockId);
        const calls = yield* Ref.get(fake.calls);

        expect(foreign).toMatchObject({ status: "failed", reason: "forbidden" });
        expect(workspace).toMatchObject({ status: "failed", reason: "unavailable" });
        expect(calls.map(({ type }) => type)).not.toContain("block.action");
      }).pipe(Effect.provide(BlocksTestLayer)),
    { timeout: 60_000 },
  );
});

describe("MatchIntegrationReferenceUrl", () => {
  it.effect(
    "reports the most specific pattern of the dev install's manifest",
    () =>
      Effect.gen(function* () {
        const { devInstallId } = yield* seedDevInstall(
          blocksManifest({
            references: [
              {
                kind: "deployment",
                title: "Deployment",
                patterns: [
                  { id: "anything", pattern: "https://deploy.example.com/*" },
                  { id: "deploy", pattern: "https://deploy.example.com/:project/:deployment" },
                ],
                searchable: true,
                hasBlock: false,
              },
            ],
          }),
        );

        const matched = yield* matchAs(OWNER, devInstallId, "https://deploy.example.com/web/42");
        const unmatched = yield* matchAs(OWNER, devInstallId, "https://elsewhere.example.com/42");
        const foreign = yield* matchAs(
          MEMBER,
          devInstallId,
          "https://deploy.example.com/web/42",
        ).pipe(Effect.flip);

        expect(matched.match).toEqual({
          kind: "deployment",
          patternId: "deploy",
          params: { project: "web", deployment: "42" },
        });
        expect(unmatched.match).toBeNull();
        expect(foreign).toMatchObject({ _tag: "IntegrationBlockInstallNotFoundError" });
      }).pipe(Effect.provide(BlocksTestLayer)),
    { timeout: 60_000 },
  );
});
