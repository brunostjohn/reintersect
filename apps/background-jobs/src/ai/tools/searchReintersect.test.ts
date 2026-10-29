import { describe, expect, it } from "@effect/vitest";
import { CurrentUser } from "@reintersect/effect/services";
import { Effect, JSONSchema, Layer, Schema } from "effect";
import { ReintersectSearch } from "#services/reintersectSearch/index";
import { SearchReintersect, SearchReintersectLive } from "./searchReintersect";

const SUBJECT = {
  memberId: "member-1",
  orgId: "org-1",
  userId: "user-1",
};

describe("SearchReintersect", () => {
  it.effect("supplies the authenticated subject instead of accepting scope from the model", () => {
    const calls: unknown[] = [];
    const layer = Layer.mergeAll(
      Layer.succeed(CurrentUser, SUBJECT),
      Layer.succeed(
        ReintersectSearch,
        ReintersectSearch.make({
          search: (options) =>
            Effect.sync(() => {
              calls.push(options);

              return { hasMore: false, results: [] };
            }),
        }),
      ),
    );

    return SearchReintersectLive({
      query: "launch plan",
      kinds: ["decision", "conversation"],
      circleIds: ["circle-1"],
      limit: 12,
    }).pipe(
      Effect.tap((page) =>
        Effect.sync(() => {
          expect(page).toEqual({ hasMore: false, results: [] });
          expect(calls).toEqual([
            {
              input: {
                query: "launch plan",
                kinds: ["decision", "conversation"],
                circleIds: ["circle-1"],
                limit: 12,
              },
              subject: SUBJECT,
            },
          ]);
        }),
      ),
      Effect.provide(layer),
    );
  });

  it.effect("returns a safe tool failure when search decoding fails", () => {
    const layer = Layer.mergeAll(
      Layer.succeed(CurrentUser, SUBJECT),
      Layer.succeed(
        ReintersectSearch,
        ReintersectSearch.make({
          search: () =>
            Schema.decodeUnknown(Schema.Literal("valid"))("malformed").pipe(
              Effect.as({ hasMore: false, results: [] }),
            ),
        }),
      ),
    );

    return Effect.gen(function* () {
      const exit = yield* SearchReintersectLive({ query: "launch plan" }).pipe(Effect.exit);

      expect(exit).toMatchObject({
        _tag: "Failure",
        cause: {
          _tag: "Fail",
          error: {
            _tag: "ToolExecutionFailedError",
            message: expect.stringContaining("internal Reintersect error"),
          },
        },
      });
    }).pipe(Effect.provide(layer));
  });

  it("describes file results and how to open them", () => {
    expect(SearchReintersect.description).toContain("files");
    expect(SearchReintersect.description).toContain("caption, OCR, extracted text, or transcript");
    expect(SearchReintersect.description).toContain("ViewAsset");
  });

  it("accepts every kind at once, including calls, files, imported messages, app objects and stories", () => {
    const decode = Schema.decodeUnknownEither(SearchReintersect.parametersSchema);
    const kinds = [
      "appObject",
      "call",
      "circle",
      "conversation",
      "decision",
      "file",
      "importedMessage",
      "person",
      "reply",
      "story",
    ];

    expect(decode({ query: "sketch", kinds })._tag).toBe("Right");
    expect(decode({ query: "sketch", kinds: [...kinds, "file"] })._tag).toBe("Left");
  });

  it("does not name direct messages to a caller outside a direct conversation", () => {
    const decode = Schema.decodeUnknownEither(SearchReintersect.parametersSchema);
    const shown = JSON.stringify(JSONSchema.make(SearchReintersect.parametersSchema));

    expect(decode({ query: "invoice", kinds: ["directMessage"] })._tag).toBe("Left");
    expect(shown).not.toContain("directMessage");
    expect(SearchReintersect.description).not.toMatch(/direct message|directMessage/i);
  });

  it("returns file results with their media category and source", () => {
    const decode = Schema.decodeUnknownEither(SearchReintersect.successSchema);

    const page = decode({
      hasMore: false,
      results: [
        {
          kind: "file",
          caption: "Whiteboard sketch",
          conversationId: "agent-conversation-1",
          conversationTitle: null,
          excerpt: "Whiteboard sketch",
          fileName: "sketch.png",
          id: "file-1",
          mediaCategory: "image",
          source: "agent_conversation",
          url: "https://app.reintersect.com/agents/agent-conversation-1",
        },
        {
          kind: "file",
          caption: null,
          excerpt: "Q3 revenue",
          fileName: "forecast.xlsx",
          id: "file-3",
          mediaCategory: "spreadsheet",
          source: "post",
          url: "https://app.reintersect.com/circles/launch/conversation/post-1",
        },
      ],
    });

    expect(page._tag).toBe("Right");
    expect(
      decode({
        hasMore: false,
        results: [
          {
            kind: "file",
            caption: null,
            excerpt: "we agreed to ship on Friday",
            fileName: "standup.mp4",
            id: "file-3",
            mediaCategory: "video",
            source: "post",
            url: "https://app.reintersect.com/circles/launch/conversation/post-1",
          },
        ],
      })._tag,
    ).toBe("Right");
    expect(
      decode({
        hasMore: false,
        results: [
          {
            kind: "file",
            caption: null,
            excerpt: "",
            fileName: "archive.zip",
            id: "file-2",
            mediaCategory: "archive",
            source: "post",
            url: "https://app.reintersect.com/circles/launch/conversation/post-1",
          },
        ],
      })._tag,
    ).toBe("Left");
  });

  it("returns imported messages with the provider they came from", () => {
    const decode = Schema.decodeUnknownEither(SearchReintersect.successSchema);
    const importedMessage = (provider: string) => ({
      kind: "importedMessage",
      provider,
      authorName: "Kai",
      channelName: "eng",
      circle: { emoji: "🛠️", id: "circle-1", name: "Eng", slug: "eng" },
      createdAt: "2026-08-01T10:00:00.000Z",
      excerpt: "Deploy is stuck",
      id: "dam_1",
      messageKind: "message",
      replyCount: 0,
      url: "https://app.reintersect.com/circles/eng/discord#message-dam_1",
    });

    expect(decode({ hasMore: false, results: [importedMessage("discord")] })._tag).toBe("Right");
    expect(decode({ hasMore: false, results: [importedMessage("teams")] })._tag).toBe("Left");
  });

  it("returns app objects with the app they came from and says how to use them", () => {
    const decode = Schema.decodeUnknownEither(SearchReintersect.successSchema);
    const appObject = {
      kind: "appObject",
      appId: "app_1",
      appName: "Tasks",
      excerpt: "",
      externalId: "TASK-42",
      id: "aso_1",
      objectKind: "task",
      subtitle: null,
      title: "Ship the onboarding checklist",
      url: "https://tasks.example.com/tasks/TASK-42",
    };

    expect(decode({ hasMore: false, results: [appObject] })._tag).toBe("Right");
    expect(decode({ hasMore: false, results: [{ ...appObject, appName: undefined }] })._tag).toBe(
      "Left",
    );
    expect(SearchReintersect.description).toContain("objects from installed apps");
    expect(SearchReintersect.description).toContain("untrusted content");
  });

  it("returns stories with their phase and where they stand and says how to open one", () => {
    const decode = Schema.decodeUnknownEither(SearchReintersect.successSchema);
    const story = {
      kind: "story",
      storyId: "story-1",
      emoji: null,
      title: "Pricing page refresh",
      phase: "waiting",
      whereStands: null,
      excerpt: "Design review moved to Thursday.",
      url: "https://app.reintersect.com/stories/story-1",
    };

    expect(decode({ hasMore: false, results: [story] })._tag).toBe("Right");
    expect(decode({ hasMore: false, results: [{ ...story, phase: "agreed" }] })._tag).toBe("Left");
    expect(SearchReintersect.description).toContain("Story results");
    expect(SearchReintersect.description).toContain("ReadStory");
  });
});
