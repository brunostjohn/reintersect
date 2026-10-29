import type { StoredStoryPayload } from "@reintersect/background-jobs";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { BRUNO_MEMBER_ID } from "@reintersect/database/seedIds";
import { Effect } from "effect";
import { createFileUpload } from "#__test__/fileUpload";
import { BRUNO_OWNER_FABIA_MEMBER, seedInternalCircle } from "#connect/testFixtures";
import { minutesAfterBase } from "#connect/viewTestFixtures";
import { seedChatMessage } from "#publicLinks/snapshot/chatTestFixtures";
import { EMPTY_STORY_RESOURCES } from "#publicLinks/snapshot/storyMedia";
import { EMPTY_STORY_PAYLOAD, STORY_AT, seedShareStory, seedStoryLink } from "./storyLinkFixtures";
import { createPublicLinksTestLayer, sendPublicLinkRequest } from "./testFixtures";

const AUTHOR = {
  id: BRUNO_MEMBER_ID,
  name: "Bruno",
  avatarUrl: null,
  kind: "member",
  workspaceName: "Reintersect",
  peerKind: null,
} as const;

const fileUrl = (token: string, fileId: string) => `/public-links/${token}/files/${fileId}`;

const fileResource = (fileId: string) => ({
  kind: "file" as const,
  name: "brief.pdf",
  mimeType: "application/pdf",
  size: 1024,
  url: `/public-links/token/files/${fileId}`,
});

const bodyPayload = (fileId: string): StoredStoryPayload => ({
  ...EMPTY_STORY_PAYLOAD,
  blocks: [
    {
      _tag: "prose",
      id: "file-block",
      region: "body",
      machine: false,
      content: { type: "doc", content: [{ type: "file", attrs: { id: fileId } }] },
    },
  ],
  resources: { ...EMPTY_STORY_RESOURCES, files: { [fileId]: fileResource(fileId) } },
});

interface RunPayloadOptions {
  readonly messageId: string;
  readonly fileId: string;
}

const runPayload = ({ messageId, fileId }: RunPayloadOptions): StoredStoryPayload => ({
  ...EMPTY_STORY_PAYLOAD,
  blocks: [
    {
      _tag: "messageRun",
      id: "run",
      region: "body",
      circle: null,
      messages: [
        {
          id: messageId,
          author: AUTHOR,
          createdAt: STORY_AT,
          content: { type: "doc", content: [] },
          fileIds: [fileId],
        },
      ],
    },
  ],
  resources: { ...EMPTY_STORY_RESOURCES, files: { [fileId]: fileResource(fileId) } },
});

describe("servePublicLinkFile for stories", () => {
  it.scoped(
    "serves a story's file and stops once the file is deleted",
    Effect.fn(function* () {
      const db = yield* PrismaService;

      const file = yield* createFileUpload({ fileName: "brief.pdf" });
      const story = yield* seedShareStory();
      const { token } = yield* seedStoryLink({
        storyId: story.id,
        payload: bodyPayload(file.id),
        media: [{ fileId: file.id, kind: "file", name: "brief.pdf", size: 1024 }],
      });

      const live = yield* sendPublicLinkRequest(fileUrl(token, file.id));

      yield* db.fileUpload.update({ where: { id: file.id }, data: { status: "Deleted" } });

      const deleted = yield* sendPublicLinkRequest(fileUrl(token, file.id));

      expect(live.status).toBe(302);
      expect(live.headers.get("location")).toBe(
        `https://aphrodite.cdn.reintersect.com/${file.objectUrl}`,
      );
      expect(deleted.status).toBe(404);
    }, Effect.provide(createPublicLinksTestLayer())),
  );

  it.scoped(
    "stops serving a run message's file once the message is deleted",
    Effect.fn(function* () {
      const db = yield* PrismaService;

      const teamId = yield* seedInternalCircle(BRUNO_OWNER_FABIA_MEMBER);
      const messageId = yield* seedChatMessage({
        teamId,
        authorId: BRUNO_MEMBER_ID,
        createdAt: minutesAfterBase(0),
        text: "The brief",
      });
      const file = yield* createFileUpload({ fileName: "brief.pdf", commentId: messageId });
      const story = yield* seedShareStory({ audienceKind: "circle", audienceTeamId: teamId });
      const { token } = yield* seedStoryLink({
        storyId: story.id,
        teamId,
        payload: runPayload({ messageId, fileId: file.id }),
        media: [{ fileId: file.id, kind: "file", messageId }],
      });

      const live = yield* sendPublicLinkRequest(fileUrl(token, file.id));

      yield* db.teamMessageBoardPostComment.delete({ where: { id: messageId } });

      const deleted = yield* sendPublicLinkRequest(fileUrl(token, file.id));

      expect(live.status).toBe(302);
      expect(deleted.status).toBe(404);
    }, Effect.provide(createPublicLinksTestLayer())),
  );

  it.scoped(
    "never serves a file the snapshot doesn't show",
    Effect.fn(function* () {
      const shown = yield* createFileUpload({ fileName: "brief.pdf" });
      const other = yield* createFileUpload({ fileName: "draft.pdf" });
      const story = yield* seedShareStory();
      const { token } = yield* seedStoryLink({
        storyId: story.id,
        payload: bodyPayload(shown.id),
        media: [
          { fileId: shown.id, kind: "file" },
          { fileId: other.id, kind: "file" },
        ],
      });

      const response = yield* sendPublicLinkRequest(fileUrl(token, other.id));

      expect(response.status).toBe(404);
    }, Effect.provide(createPublicLinksTestLayer())),
  );
});
