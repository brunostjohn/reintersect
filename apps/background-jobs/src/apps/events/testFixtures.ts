import type { AppInstallKind, TeamVisibility } from "@reintersect/database/generatedClient";
import type { JSONContent } from "@tiptap/core";
import { createId } from "@paralleldrive/cuid2";
import { PrismaService } from "@reintersect/database";
import {
  BRUNO_MEMBER_ID,
  REINTERSECT_ORG_ID,
  seedApp,
  seedAppInstall,
} from "@reintersect/zero/test";
import { Array, Effect } from "effect";

interface SeedCircleOptions {
  readonly visibility: TeamVisibility;
  readonly external?: boolean;
  readonly memberIds?: ReadonlyArray<string>;
}

export const seedCircle = Effect.fn("test.appEvents.seedCircle")(function* ({
  visibility,
  external = false,
  memberIds = [BRUNO_MEMBER_ID],
}: SeedCircleOptions) {
  const db = yield* PrismaService;

  const id = createId();

  yield* db.team.create({
    data: {
      id,
      name: `Circle ${id}`,
      emoji: "🚀",
      slug: `circle-${id}`,
      orgId: REINTERSECT_ORG_ID,
      visibility,
      external,
      teamMembers: {
        create: Array.map(memberIds, (memberId) => ({ memberId, role: "member" as const })),
      },
      head: { create: { createdAt: new Date() } },
    },
  });

  return id;
});

interface SeedEventInstallOptions {
  readonly events: ReadonlyArray<string>;
  readonly scopes: ReadonlyArray<string>;
  readonly kind?: AppInstallKind;
  readonly memberId?: string;
}

export const seedEventInstall = Effect.fn("test.appEvents.seedInstall")(function* ({
  events,
  scopes,
  kind,
  memberId,
}: SeedEventInstallOptions) {
  const db = yield* PrismaService;

  const { appId, versionId } = yield* seedApp();

  yield* db.appVersion.update({
    where: { id: versionId },
    data: { manifest: { schemaVersion: 1, events: [...events], scopes: [...scopes] } },
  });

  const installId = yield* seedAppInstall({ appId, versionId, kind, memberId });

  yield* db.appInstall.update({ where: { id: installId }, data: { scopes: [...scopes] } });

  return installId;
});

export const paragraphDocument = (...content: ReadonlyArray<JSONContent>) => ({
  type: "doc",
  content: [{ type: "paragraph", content: [...content] }],
});

export const textContent = (text: string) => ({ type: "text", text });

export const appMention = (installId: string) => ({
  type: "mention",
  attrs: { itemType: "app", id: installId, text: "Deploy board", emoji: null, contextLabel: null },
});

interface SeedConversationOptions {
  readonly teamId: string;
  readonly content: JSONContent;
  readonly authorId?: string;
}

export const seedConversation = Effect.fn("test.appEvents.seedConversation")(function* ({
  teamId,
  content,
  authorId = BRUNO_MEMBER_ID,
}: SeedConversationOptions) {
  const db = yield* PrismaService;

  const id = createId();

  yield* db.teamMessageBoardPost.create({
    data: {
      id,
      title: paragraphDocument(textContent("Launch plan")),
      content,
      teamId,
      authorId,
    },
  });

  return id;
});

export const lifecycleRows = Effect.flatMap(PrismaService, (db) =>
  db.appDelivery.findMany({
    where: { class: "Lifecycle" },
    select: { installId: true, type: true, payload: true },
    orderBy: { createdAt: "asc" },
  }),
);

export const rowsFor = (installId: string) =>
  Effect.map(
    lifecycleRows,
    Array.filter((row) => row.installId === installId),
  );
