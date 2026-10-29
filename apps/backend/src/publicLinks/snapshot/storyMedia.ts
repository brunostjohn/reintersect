import type { ConnectViewResources } from "@reintersect/effect/schema";
import { PrismaService } from "@reintersect/database";
import { Array, Effect } from "effect";
import { DbError } from "#errors/index";
import { CHAT_FILE_SELECT, publicFileResources } from "./chatMedia";

type MergedResources = Pick<
  ConnectViewResources,
  "files" | "videos" | "mentions" | "customEmoji" | "references"
>;

export const EMPTY_STORY_RESOURCES: ConnectViewResources = {
  files: {},
  videos: {},
  customEmoji: {},
  mentions: {},
  quotes: {},
  references: {},
  referenceWhy: {},
  decisions: {},
  textReactions: {},
  slack: {},
  chat: {},
  screenStudio: {},
  calls: {},
  integrationBlocks: {},
};

export const mergeStoryResources = (parts: ReadonlyArray<Partial<MergedResources>>) =>
  Array.reduce(
    parts,
    EMPTY_STORY_RESOURCES,
    (merged, part): ConnectViewResources => ({
      ...merged,
      files: { ...merged.files, ...part.files },
      videos: { ...merged.videos, ...part.videos },
      mentions: { ...merged.mentions, ...part.mentions },
      customEmoji: { ...merged.customEmoji, ...part.customEmoji },
      references: { ...merged.references, ...part.references },
    }),
  );

export interface LoadStoryBodyFilesOptions {
  readonly organizationId: string;
  readonly token: string;
  readonly fileIds: ReadonlyArray<string>;
}

export const loadStoryBodyFiles = Effect.fn("publicLinks.snapshot.storyBodyFiles")(function* ({
  organizationId,
  token,
  fileIds,
}: LoadStoryBodyFilesOptions) {
  const db = yield* PrismaService;

  if (!Array.isNonEmptyReadonlyArray(fileIds)) return publicFileResources({ token, rows: [] });

  const rows = yield* db.fileUpload
    .findMany({
      where: {
        id: { in: Array.dedupe(fileIds) },
        status: "Uploaded",
        member: { organizationId },
        uploadLocation: null,
        commentId: null,
        agentConversationId: null,
      },
      select: CHAT_FILE_SELECT,
    })
    .pipe(Effect.mapError(() => new DbError({ message: "Failed to load a story's files" })));

  return publicFileResources({ token, rows });
});
