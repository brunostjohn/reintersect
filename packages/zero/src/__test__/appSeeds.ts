import type { AppInstallKind, AppInstallStatus } from "@reintersect/database/zero";
import { createId } from "@paralleldrive/cuid2";
import { BRUNO_MEMBER_ID, PrismaService, REINTERSECT_ORG_ID } from "@reintersect/database";
import { Effect } from "effect";
import { validParagraphContent } from "./tiptapContent";

interface SeedAppOptions {
  readonly ownerMemberId?: string;
  readonly organizationId?: string;
  readonly archivedAt?: Date;
  readonly manifest?: Record<string, unknown>;
}

export const seedApp = Effect.fn("test.seedApp")(function* ({
  ownerMemberId = BRUNO_MEMBER_ID,
  organizationId = REINTERSECT_ORG_ID,
  archivedAt,
  manifest = { schemaVersion: 1 },
}: SeedAppOptions = {}) {
  const db = yield* PrismaService;
  const appId = createId();
  const versionId = createId();

  yield* db.app.create({
    data: {
      id: appId,
      slug: `app-${appId}`,
      name: "Deploy board",
      organizationId,
      ownerMemberId,
      clientId: `client-${appId}`,
      archivedAt,
    },
  });
  yield* db.appVersion.create({
    data: {
      id: versionId,
      appId,
      number: 1,
      manifest,
      manifestHash: `hash-${versionId}`,
      accessDigest: `digest-${versionId}`,
      status: "Published",
      createdVia: "Member",
      createdByMemberId: ownerMemberId,
    },
  });

  return { appId, versionId };
});

interface SeedAppInstallOptions {
  readonly appId: string;
  readonly versionId: string;
  readonly kind?: AppInstallKind;
  readonly memberId?: string;
  readonly status?: AppInstallStatus;
  readonly organizationId?: string;
}

export const seedAppInstall = Effect.fn("test.seedAppInstall")(function* ({
  appId,
  versionId,
  kind = "Workspace",
  memberId,
  status = "Active",
  organizationId = REINTERSECT_ORG_ID,
}: SeedAppInstallOptions) {
  const db = yield* PrismaService;
  const id = createId();

  yield* db.appInstall.create({
    data: {
      id,
      appId,
      versionId,
      organizationId,
      kind,
      memberId,
      status,
      installedByMemberId: BRUNO_MEMBER_ID,
    },
  });

  return id;
});

interface SeedIntegrationBlockOptions {
  readonly postId?: string;
  readonly commentId?: string;
  readonly messageId?: string;
  readonly teamId?: string;
  readonly createdByMemberId?: string;
  readonly final?: boolean;
  readonly reopenable?: boolean;
  readonly removedAt?: Date;
  readonly createdAt?: Date;
}

export const seedIntegrationBlock = Effect.fn("test.seedIntegrationBlock")(function* (
  options: SeedIntegrationBlockOptions,
) {
  const db = yield* PrismaService;
  const { appId, versionId } = yield* seedApp();
  const installId = yield* seedAppInstall({ appId, versionId });
  const id = createId();

  yield* db.integrationBlock.create({
    data: {
      id,
      appId,
      installId,
      organizationId: REINTERSECT_ORG_ID,
      blockType: "deploy",
      tree: { type: "uiBlock", attrs: { catalog: 1, summary: "Deploy" }, content: [] },
      treeText: "Deploy",
      summary: "Deploy",
      createdByMemberId: BRUNO_MEMBER_ID,
      insertSource: "Slash",
      ...options,
    },
  });

  return id;
});

interface SeedPostOptions {
  readonly teamId: string;
  readonly authorId?: string;
}

export const seedPost = Effect.fn("test.seedPost")(function* ({
  teamId,
  authorId = BRUNO_MEMBER_ID,
}: SeedPostOptions) {
  const db = yield* PrismaService;
  const id = createId();

  yield* db.teamMessageBoardPost.create({
    data: {
      id,
      title: validParagraphContent,
      content: validParagraphContent,
      teamId,
      authorId,
    },
  });

  return id;
});
