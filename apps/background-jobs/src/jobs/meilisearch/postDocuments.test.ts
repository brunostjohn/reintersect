import { describe, expect, it } from "@effect/vitest";
import { S3TestLayer } from "@reintersect/effect/test";
import { Effect } from "effect";
import { appActorRow, externalActorRow, memberActorRow } from "#testFixtures/actors";
import { buildPostDocument } from "./postDocuments";

const POST = {
  aiGeneratedSummary: null,
  aiGeneratedTitle: null,
  author: memberActorRow({
    id: "member-1",
    user: { firstName: "Ada", lastName: "Lovelace", name: "Countess Lovelace" },
  }),
  authorId: "member-1",
  appStreamId: null,
  appStream: null,
  appThreadKey: null,
  promotedAt: null,
  promotedByMemberId: null,
  engagedAt: null,
  lastAppActivityAt: null,
  legacyAppEventCount: 0,
  fromChat: false,
  mergedIntoPostId: null,
  content: {
    content: [{ content: [{ text: "Body", type: "text" }], type: "paragraph" }],
    type: "doc",
  },
  createdAt: new Date("2026-08-11T09:30:00.000Z"),
  updatedAt: new Date("2026-08-11T09:30:00.000Z"),
  editedAt: null,
  legacyCommentCount: 0,
  legacyEventCount: 0,
  currentDecisionId: "decision-1",
  latestDecisionRunId: null,
  liveCallId: null,
  currentDecision: {
    createdAt: new Date("2026-08-12T09:30:00.000Z"),
    document: {
      content: [
        {
          content: [{ text: "The team chose the rollback.", type: "text" }],
          type: "paragraph",
        },
      ],
      type: "doc",
    },
    titleText: "Roll the replica back",
  },
  id: "post-1",
  team: { orgId: "org-1" },
  teamId: "team-1",
  seeded: false,
  title: {
    content: [{ content: [{ text: "Title", type: "text" }], type: "paragraph" }],
    type: "doc",
  },
};

describe("buildPostDocument", () => {
  it.effect("includes the current decision projection", () =>
    Effect.gen(function* () {
      const document = yield* buildPostDocument(POST);

      expect(document).toMatchObject({
        authorName: "Countess Lovelace",
        decisionDocumentText: "The team chose the rollback.",
        decisionTitle: "Roll the replica back",
        decidedAt: Math.floor(new Date("2026-08-12T09:30:00.000Z").getTime() / 1000),
      });
    }).pipe(Effect.provide(S3TestLayer)),
  );

  it.effect("keeps the member author foreign key and marks a member conversation", () =>
    Effect.gen(function* () {
      const document = yield* buildPostDocument(POST);

      expect(document).toMatchObject({
        author: "member-1",
        authorName: "Countess Lovelace",
        authorKind: "member",
        appConversation: false,
        promoted: false,
      });
      expect(document).not.toHaveProperty("authorAvatarUrl");
      expect(document).not.toHaveProperty("appStreamId");
      expect(document).not.toHaveProperty("appStreamName");
    }).pipe(Effect.provide(S3TestLayer)),
  );

  it.effect(
    "omits the author foreign key and carries the app identity for an app conversation",
    () =>
      Effect.gen(function* () {
        const document = yield* buildPostDocument({
          ...POST,
          author: appActorRow({
            id: "actor-app-1",
            streamId: "stream-1",
            streamName: "GitHub",
            displayName: "Dependabot",
            avatarUrl: "https://example.com/dependabot.png",
          }),
          authorId: "actor-app-1",
          appStreamId: "stream-1",
          appStream: { id: "stream-1", name: "GitHub" },
          promotedAt: new Date("2026-08-11T10:00:00.000Z"),
          promotedByMemberId: "member-1",
        });

        expect(document).not.toHaveProperty("author");
        expect(document).toMatchObject({
          authorName: "Dependabot",
          authorKind: "app",
          authorAvatarUrl: "https://example.com/dependabot.png",
          appStreamId: "stream-1",
          appStreamName: "GitHub",
          appConversation: true,
          promoted: true,
        });
      }).pipe(Effect.provide(S3TestLayer)),
  );

  it.effect("indexes the written title over the machine title", () =>
    Effect.gen(function* () {
      const document = yield* buildPostDocument({ ...POST, aiGeneratedTitle: "Machine title" });

      expect(document).toMatchObject({
        titleMarkdown: "Title",
        titleWithoutMarkdown: "Title",
        betterTitle: "Machine title",
      });
    }).pipe(Effect.provide(S3TestLayer)),
  );

  it.effect("indexes the machine title for a conversation derived from chat", () =>
    Effect.gen(function* () {
      const document = yield* buildPostDocument({
        ...POST,
        fromChat: true,
        title: { content: [{ type: "paragraph" }], type: "doc" },
        aiGeneratedTitle: "Weekly planning call moved to Tuesday at 10am",
      });

      expect(document).toMatchObject({
        titleMarkdown: "Weekly planning call moved to Tuesday at 10am",
        titleWithoutMarkdown: "Weekly planning call moved to Tuesday at 10am",
        betterTitle: "Weekly planning call moved to Tuesday at 10am",
      });
    }).pipe(Effect.provide(S3TestLayer)),
  );

  it.effect("indexes an external author with its absolute avatar and workspace", () =>
    Effect.gen(function* () {
      const document = yield* buildPostDocument({
        ...POST,
        author: externalActorRow({
          id: "actor-external-1",
          avatarUrl: "https://avatars.slack-edge.com/aaron.png",
        }),
        authorId: "actor-external-1",
      });

      expect(document).not.toHaveProperty("author");
      expect(document).toMatchObject({
        authorName: "Aaron Boodman",
        authorKind: "external",
        authorAvatarUrl: "https://avatars.slack-edge.com/aaron.png",
        authorWorkspaceName: "Rocicorp",
      });
    }).pipe(Effect.provide(S3TestLayer)),
  );
});
