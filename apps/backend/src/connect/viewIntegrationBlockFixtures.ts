import { createId } from "@paralleldrive/cuid2";
import { PrismaService } from "@reintersect/database";
import { BRUNO_MEMBER_ID } from "@reintersect/database/seedIds";
import { makeIntegrationBlockNode } from "@reintersect/tiptap/isomorphic";
import { Effect } from "effect";

export const BLOCK_SUMMARY = "Ship web v2.4.0? Waiting on two votes.";

const text = (value: string) => ({ type: "text", text: value });

const choice = (value: string, label: string) => ({ type: "uiChoice", attrs: { value, label } });

export const viewBlockTree = (imageId: string) => ({
  type: "uiBlock",
  attrs: { catalog: 1, summary: BLOCK_SUMMARY },
  content: [
    {
      type: "uiText",
      content: [
        text("Raised in "),
        {
          type: "mention",
          attrs: {
            itemType: "post",
            id: "post_acquisitions",
            text: "Acquisition shortlist",
            emoji: null,
            contextLabel: null,
          },
        },
      ],
    },
    {
      type: "uiChoiceGroup",
      attrs: {
        input: "vote",
        label: "Ship it?",
        appearance: "list",
        scope: "viewer",
        results: "host",
        onChange: { ref: "a2" },
      },
      content: [choice("go", "Go"), choice("no", "No go")],
    },
    {
      type: "uiChoiceGroup",
      attrs: {
        input: "mood",
        label: "How do you feel?",
        appearance: "chips",
        scope: "viewer",
        results: "host",
        anonymous: true,
      },
      content: [choice("calm", "Calm"), choice("tense", "Tense")],
    },
    {
      type: "uiImage",
      attrs: { assetId: imageId, alt: "Canary error rate", aspect: "16:9", size: "md" },
    },
    { type: "uiAudienceSlot", attrs: { slot: "slot_0" } },
    {
      type: "uiTable",
      attrs: {
        label: "Builds",
        columns: [{ key: "name", label: "Build", kind: "text" }],
        rows: [
          {
            key: "build_1",
            cells: { name: "web" },
            menu: [{ itemType: "action", label: "Retry", action: { ref: "a1" } }],
          },
        ],
      },
    },
    {
      type: "uiActions",
      content: [
        {
          type: "uiButton",
          attrs: { buttonType: "action", label: "Promote", action: { ref: "a0" } },
        },
        {
          type: "uiButton",
          attrs: { buttonType: "link", label: "Open in Vercel", href: "https://vercel.com/acme" },
        },
      ],
    },
  ],
});

export const seedViewBlockApp = Effect.fn("test.seedViewBlockApp")(function* (teamId: string) {
  const db = yield* PrismaService;

  const team = yield* db.team.findUniqueOrThrow({ where: { id: teamId }, select: { orgId: true } });
  const app = yield* db.app.create({
    data: {
      slug: `view-${createId().slice(0, 10)}`,
      name: "Acme Deploys",
      organizationId: team.orgId,
      ownerMemberId: BRUNO_MEMBER_ID,
      clientId: `rac_${createId()}`,
    },
    select: { id: true, organizationId: true },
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
      organizationId: app.organizationId,
      installedByMemberId: BRUNO_MEMBER_ID,
      scopes: ["blocks:write"],
    },
    select: { id: true },
  });

  return { appId: app.id, installId: install.id };
});

export type ViewBlockApp = Effect.Effect.Success<ReturnType<typeof seedViewBlockApp>>;

export const viewBlockNode = (app: ViewBlockApp, blockId: string) =>
  makeIntegrationBlockNode({
    blockId,
    appId: app.appId,
    blockType: "go-no-go",
    title: "Go or no go",
    summary: "Ship web?",
  });

export interface SeedViewBlockOptions {
  readonly app: ViewBlockApp;
  readonly id: string;
  readonly teamId: string;
  readonly postId: string;
  readonly commentId?: string;
  readonly tree: object;
  readonly removed?: boolean;
}

export const seedViewBlock = Effect.fn("test.seedViewBlock")(function* ({
  app,
  id,
  teamId,
  postId,
  commentId,
  tree,
  removed = false,
}: SeedViewBlockOptions) {
  const db = yield* PrismaService;

  const team = yield* db.team.findUniqueOrThrow({ where: { id: teamId }, select: { orgId: true } });

  return yield* db.integrationBlock.create({
    data: {
      id,
      appId: app.appId,
      installId: app.installId,
      organizationId: team.orgId,
      teamId,
      postId,
      commentId: commentId ?? null,
      blockType: "go-no-go",
      tree,
      treeText: "",
      summary: BLOCK_SUMMARY,
      revision: 3,
      removedAt: removed ? new Date() : null,
      createdByMemberId: BRUNO_MEMBER_ID,
      insertSource: "Slash",
    },
  });
});

export interface SeedViewBlockMirrorOptions {
  readonly id: string;
  readonly teamId: string;
  readonly postId: string;
  readonly tree: object;
  readonly appSystem?: boolean;
}

export const seedViewBlockMirror = Effect.fn("test.seedViewBlockMirror")(function* ({
  id,
  teamId,
  postId,
  tree,
  appSystem = false,
}: SeedViewBlockMirrorOptions) {
  const db = yield* PrismaService;

  const team = yield* db.team.findUniqueOrThrow({ where: { id: teamId }, select: { orgId: true } });

  return yield* db.integrationBlockMirror.create({
    data: {
      id,
      originBlockId: createId(),
      peerId: createId(),
      organizationId: team.orgId,
      teamId,
      postId,
      appId: "app_rocicorp_deploys",
      appName: "Rocicorp Deploys",
      appIconKey: "apps/rocicorp.png",
      appSystem,
      originWorkspaceName: "Rocicorp",
      blockType: "go-no-go",
      title: "Go or no go",
      summary: BLOCK_SUMMARY,
      tree,
      revision: 5,
    },
  });
});

export interface LocateBlockImageOptions {
  readonly fileId: string;
  readonly blockId: string;
  readonly uploadLocation?: "IntegrationBlock" | "IntegrationBlockMirror";
}

export const locateBlockImage = ({
  fileId,
  blockId,
  uploadLocation = "IntegrationBlock",
}: LocateBlockImageOptions) =>
  Effect.flatMap(PrismaService, (db) =>
    db.fileUpload.update({ where: { id: fileId }, data: { uploadLocation, locationId: blockId } }),
  );
