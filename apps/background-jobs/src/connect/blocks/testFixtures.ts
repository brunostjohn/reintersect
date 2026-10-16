import { createId } from "@paralleldrive/cuid2";
import { PrismaService } from "@reintersect/database";
import { makeIntegrationBlockNode } from "@reintersect/tiptap/isomorphic";
import { BRUNO_MEMBER_ID } from "@reintersect/zero/test";
import { Effect, Option } from "effect";

export const BLOCK_TITLE = "Go or no go";

export const BLOCK_SUMMARY_AT_INSERT = "Ship web? Voting opened.";

export const SLOT_TEXT = "Rollback plan for admins only";

export const seedConnectBlockApp = Effect.fn("test.seedConnectBlockApp")(function* (
  organizationId: string,
) {
  const db = yield* PrismaService;

  const app = yield* db.app.create({
    data: {
      slug: `connect-${createId().slice(0, 10)}`,
      name: "Acme Deploys",
      organizationId,
      ownerMemberId: BRUNO_MEMBER_ID,
      clientId: `rac_${createId()}`,
    },
    select: { id: true },
  });
  const version = yield* db.appVersion.create({
    data: {
      appId: app.id,
      number: 1,
      manifest: {},
      manifestHash: createId(),
      accessDigest: "access-digest",
      status: "Published",
      createdVia: "Member",
    },
    select: { id: true },
  });
  const install = yield* db.appInstall.create({
    data: {
      appId: app.id,
      versionId: version.id,
      kind: "Workspace",
      organizationId,
      installedByMemberId: BRUNO_MEMBER_ID,
      scopes: ["blocks:write"],
    },
    select: { id: true },
  });

  return { appId: app.id, installId: install.id, organizationId };
});

export type ConnectBlockApp = Effect.Effect.Success<ReturnType<typeof seedConnectBlockApp>>;

export const connectBlockNode = (app: ConnectBlockApp, blockId: string) =>
  makeIntegrationBlockNode({
    blockId,
    appId: app.appId,
    blockType: "go-no-go",
    title: BLOCK_TITLE,
    summary: BLOCK_SUMMARY_AT_INSERT,
  });

export interface SeedConnectBlockOptions {
  readonly app: ConnectBlockApp;
  readonly id: string;
  readonly teamId: string;
  readonly postId: string | null;
  readonly commentId?: string;
  readonly summary: string;
  readonly imageAssetId?: string;
}

export const seedConnectBlock = Effect.fn("test.seedConnectBlock")(function* ({
  app,
  id,
  teamId,
  postId,
  commentId,
  summary,
  imageAssetId,
}: SeedConnectBlockOptions) {
  const db = yield* PrismaService;

  const tree = {
    type: "uiBlock",
    attrs: { catalog: 1, summary },
    content: [
      { type: "uiText", content: [{ type: "text", text: summary }] },
      ...Option.toArray(
        Option.map(Option.fromNullable(imageAssetId), (assetId) => ({
          type: "uiImage",
          attrs: { assetId, alt: "Canary error rate", aspect: "16:9", size: "md" },
        })),
      ),
      { type: "uiAudienceSlot", attrs: { slot: "slot_0" } },
      {
        type: "uiActions",
        content: [
          {
            type: "uiButton",
            attrs: { buttonType: "action", label: "Promote", action: { ref: "a0" } },
          },
        ],
      },
    ],
  };

  yield* db.integrationBlock.create({
    data: {
      id,
      appId: app.appId,
      installId: app.installId,
      organizationId: app.organizationId,
      teamId,
      postId,
      commentId: commentId ?? null,
      blockType: "go-no-go",
      tree,
      treeText: summary,
      summary,
      revision: 1,
      createdByMemberId: BRUNO_MEMBER_ID,
      insertSource: "Slash",
      audienceSlots: {
        create: {
          slot: "slot_0",
          kind: "Admins",
          tree: {
            type: "uiBlock",
            attrs: { catalog: 1, summary: SLOT_TEXT },
            content: [{ type: "uiText", content: [{ type: "text", text: SLOT_TEXT }] }],
          },
          treeText: SLOT_TEXT,
          revision: 1,
        },
      },
    },
  });
});

export interface RenderBlockOptions {
  readonly id: string;
  readonly summary: string;
}

export const renderConnectBlock = ({ id, summary }: RenderBlockOptions) =>
  Effect.flatMap(PrismaService, (db) =>
    db.integrationBlock.update({
      where: { id },
      data: { summary, revision: { increment: 1 } },
    }),
  );
