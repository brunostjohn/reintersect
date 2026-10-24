import { OpenRouterClient } from "@effect/ai-openrouter";
import { HttpClient, type HttpClientRequest, HttpClientResponse } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { AiPrivacyMode } from "@reintersect/effect/services";
import { AiObservabilityTestLayer, PosthogTest } from "@reintersect/effect/test";
import { textDocument } from "@reintersect/tiptap/isomorphic";
import {
  BRUNO_MEMBER_ID,
  BRUNO_TEAM_ID,
  createAllDbsLayer,
  REINTERSECT_ORG_ID,
} from "@reintersect/zero/test";
import { Array, ConfigProvider, Effect, FiberRef, Layer, Option, Redacted, Ref } from "effect";
import { vi } from "vitest";
import { summarizePost } from "#jobs/createAISummaryAndNotify.utils";
import { SummarizeImportedPost } from "#jobs/summarizeImportedPost";
import { SearchSyncScheduler } from "#services/searchSync";

vi.mock("#jobs/createAISummaryAndNotify.utils", () => ({
  summarizePost: vi.fn(() =>
    Effect.succeed({
      contentSummary: "Kai asked about the stuck deploy.",
      betterTitle: "Stuck deploy",
    }),
  ),
}));

const POST_ID = "deploy-is-stuck-abcd1234";
const IMPORT_ID = "slack-import-titles";
const PARENT_TS = "1785578400.000100";
const FIRST_SENTENCE = "Deploy is stuck on the migration step.";

const scheduledSyncs = Ref.unsafeMake<ReadonlyArray<string>>([]);
const modelRequests = Ref.unsafeMake<ReadonlyArray<string>>([]);
const modelReplies = Ref.unsafeMake<ReadonlyArray<string>>([]);

const scriptedModel = HttpClient.make((request: HttpClientRequest.HttpClientRequest) =>
  Effect.gen(function* () {
    const sent = yield* Ref.updateAndGet(
      modelRequests,
      Array.append(
        request.body._tag === "Uint8Array" ? new TextDecoder().decode(request.body.body) : "",
      ),
    );
    const reply = Array.get(yield* Ref.get(modelReplies), sent.length - 1);
    const response = Option.match(reply, {
      onNone: () =>
        new Response(JSON.stringify({ error: { code: 400, message: "no" } }), {
          status: 400,
          headers: { "content-type": "application/json" },
        }),
      onSome: (title) =>
        new Response(
          JSON.stringify({
            id: `gen-${sent.length}`,
            model: "openai/gpt-6-luna",
            object: "chat.completion",
            created: 1_700_000_000,
            choices: [
              {
                index: 0,
                finish_reason: "stop",
                message: { role: "assistant", content: JSON.stringify({ title }) },
              },
            ],
            usage: { prompt_tokens: 300, completion_tokens: 10, total_tokens: 310 },
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        ),
    });

    return HttpClientResponse.fromWeb(request, response);
  }),
);

const testLayer = Layer.mergeAll(
  createAllDbsLayer({ seed: true }),
  AiObservabilityTestLayer,
  OpenRouterClient.layer({ apiKey: Redacted.make("test-key") }).pipe(
    Layer.provide(Layer.succeed(HttpClient.HttpClient, scriptedModel)),
  ),
  Layer.succeed(SearchSyncScheduler, {
    scheduleAgentConversationMessagesSync: () => Effect.void,
    schedulePostSync: (postId) => Ref.update(scheduledSyncs, Array.append(postId)),
    schedulePostDecisionSync: () => Effect.void,
    scheduleMemorySync: () => Effect.void,
    scheduleMemoriesSync: () => Effect.void,
    scheduleAssetSync: () => Effect.void,
    scheduleCallTranscriptSync: () => Effect.void,
    scheduleLinkSync: () => Effect.void,
  }),
);

interface ArchiveRow {
  readonly id: string;
  readonly ts: string;
  readonly kind: "message" | "threadParent" | "threadReply";
  readonly authorId: string;
  readonly text: string;
  readonly postId?: string;
}

const archiveRow = ({ id, ts, kind, authorId, text, postId }: ArchiveRow) => ({
  id,
  organizationId: REINTERSECT_ORG_ID,
  importId: IMPORT_ID,
  teamId: BRUNO_TEAM_ID,
  sourceChannelId: "C_ENG",
  provider: "slack" as const,
  sourceChannelName: "eng",
  sourceMessageId: ts,
  sourceThreadId: kind === "message" ? null : PARENT_TS,
  kind,
  authorId,
  content: textDocument(text),
  plainText: text,
  createdAt: new Date(Number(ts) * 1000),
  postId: postId ?? null,
});

const seed = Effect.gen(function* () {
  const db = yield* PrismaService;

  yield* Ref.set(scheduledSyncs, []);
  yield* Ref.set(modelRequests, []);
  const actor = yield* db.actor.create({ data: { kind: "imported", displayName: "Kai" } });
  yield* db.teamMessageBoardPost.create({
    data: {
      id: POST_ID,
      title: textDocument(FIRST_SENTENCE),
      content: textDocument(`${FIRST_SENTENCE} Can someone look?`),
      teamId: BRUNO_TEAM_ID,
      authorId: actor.id,
      createdAt: new Date("2026-08-01T10:00:00.000Z"),
    },
  });
  yield* db.chatImport.create({
    data: {
      id: IMPORT_ID,
      organizationId: REINTERSECT_ORG_ID,
      activeOrganizationId: REINTERSECT_ORG_ID,
      createdByMemberId: BRUNO_MEMBER_ID,
      provider: "slack",
      source: "export",
    },
  });
  yield* db.chatImportPerson.createMany({
    data: [
      { id: "person-kai", importId: IMPORT_ID, sourceUserId: "U_KAI", displayName: "kai" },
      { id: "person-lin", importId: IMPORT_ID, sourceUserId: "U_LIN", displayName: "lin" },
    ],
  });
  yield* db.chatArchiveMessage.createMany({
    data: [
      archiveRow({
        id: "sam_parent",
        ts: PARENT_TS,
        kind: "threadParent",
        authorId: "person-kai",
        text: `${FIRST_SENTENCE} Can someone look?`,
        postId: POST_ID,
      }),
      archiveRow({
        id: "sam_reply",
        ts: "1785578460.000200",
        kind: "threadReply",
        authorId: "person-lin",
        text: "looking now",
      }),
      archiveRow({
        id: "sam_kai_older",
        ts: "1785500000.000100",
        kind: "message",
        authorId: "person-kai",
        text: "ship it, the db migration looks fine",
      }),
      archiveRow({
        id: "sam_lin_other",
        ts: "1785500100.000100",
        kind: "message",
        authorId: "person-lin",
        text: "lin writes about lunch plans",
      }),
    ],
  });
});

const run = SummarizeImportedPost.run({ postId: POST_ID, userId: "user-1" }, Option.none());

const loadPost = Effect.flatMap(PrismaService, (db) =>
  db.teamMessageBoardPost.findUniqueOrThrow({ where: { id: POST_ID } }),
);

describe("SummarizeImportedPost", () => {
  it.effect("writes the voiced title, the AI title and summary, then reindexes", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* seed;
      yield* Ref.set(modelReplies, ["migration step blocking the deploy"]);
      const team = yield* db.team.findUniqueOrThrow({ where: { id: BRUNO_TEAM_ID } });

      yield* run;
      const post = yield* loadPost;
      const [request] = yield* Ref.get(modelRequests);

      expect(post.title).toEqual(textDocument("migration step blocking the deploy"));
      expect(post).toMatchObject({
        aiGeneratedTitle: "Stuck deploy",
        aiGeneratedSummary: "Kai asked about the stuck deploy.",
      });
      expect(vi.mocked(summarizePost)).toHaveBeenCalledWith(
        expect.objectContaining({
          orgId: team.orgId,
          postId: POST_ID,
          authorName: "Kai",
          titleMarkdown: FIRST_SENTENCE,
        }),
      );
      expect(request).toContain("openai/gpt-6-luna");
      expect(request).toContain('\\"voiceSample\\":[\\"ship it, the db migration looks fine\\"]');
      expect(request).toContain('\\"name\\":\\"kai\\"');
      expect(request).toContain('\\"from\\":\\"lin\\"');
      expect(request).not.toContain("lunch plans");
      expect(yield* Ref.get(scheduledSyncs)).toEqual([POST_ID]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("keeps a Discord conversation's prompts and answers out of AI traces", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const posthog = yield* PosthogTest;

      yield* seed;
      yield* db.chatImport.update({ where: { id: IMPORT_ID }, data: { provider: "discord" } });
      yield* db.chatArchiveMessage.updateMany({
        where: { importId: IMPORT_ID },
        data: { provider: "discord" },
      });
      yield* Ref.set(modelReplies, ["migration step blocking the deploy"]);
      vi.mocked(summarizePost).mockImplementationOnce(() =>
        Effect.map(FiberRef.get(AiPrivacyMode), (privacyMode) => ({
          contentSummary: `privacy mode ${privacyMode}`,
          betterTitle: "Stuck deploy",
        })),
      );

      yield* run;
      const post = yield* loadPost;
      const generations = yield* posthog.getCapturedAiEvents;

      expect(post.title).toEqual(textDocument("migration step blocking the deploy"));
      expect(post.aiGeneratedSummary).toBe("privacy mode true");
      expect(generations).toHaveLength(1);
      expect(generations[0]?.properties).toMatchObject({ $ai_input_tokens: 300 });
      expect(generations[0]?.properties).not.toHaveProperty("$ai_input");
      expect(generations[0]?.properties).not.toHaveProperty("$ai_output_choices");
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("asks again when the voiced title only repeats the first sentence", () =>
    Effect.gen(function* () {
      yield* seed;
      yield* Ref.set(modelReplies, [
        "deploy stuck on the migration step",
        "migration step blocking the deploy",
      ]);

      yield* run;
      const post = yield* loadPost;
      const requests = yield* Ref.get(modelRequests);

      expect(post.title).toEqual(textDocument("migration step blocking the deploy"));
      expect(requests).toHaveLength(2);
      expect(requests[1]).toContain("It repeated the first message");
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("keeps the first sentence title when the model fails", () =>
    Effect.gen(function* () {
      yield* seed;
      yield* Ref.set(modelReplies, []);

      yield* run;
      const post = yield* loadPost;

      expect(post.title).toEqual(textDocument(FIRST_SENTENCE));
      expect(post.aiGeneratedSummary).toBe("Kai asked about the stuck deploy.");
      expect(yield* Ref.get(scheduledSyncs)).toEqual([POST_ID]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("keeps the first sentence title when both attempts break the rules", () =>
    Effect.gen(function* () {
      yield* seed;
      yield* Ref.set(modelReplies, ["Deploy Stuck.", "Deploy Stuck — Again."]);

      yield* run;
      const post = yield* loadPost;

      expect(yield* Ref.get(modelRequests)).toHaveLength(2);
      expect(post.title).toEqual(textDocument(FIRST_SENTENCE));
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("regenerates from the archive on a rerun instead of from its own title", () =>
    Effect.gen(function* () {
      yield* seed;
      yield* Ref.set(modelReplies, ["deploy stuck on migration", "migration step is stuck"]);

      yield* run;
      yield* run;
      const post = yield* loadPost;
      const [first, second] = yield* Ref.get(modelRequests);

      expect(post.title).toEqual(textDocument("migration step is stuck"));
      expect(second).toBe(first);
      expect(second).not.toContain("deploy stuck on migration");
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("leaves a title a person edited alone and skips the model", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* seed;
      yield* Ref.set(modelReplies, ["deploy stuck on migration"]);
      yield* db.teamMessageBoardPost.update({
        where: { id: POST_ID },
        data: { title: textDocument("Edited by hand"), editedAt: new Date() },
      });

      yield* run;
      const post = yield* loadPost;

      expect(yield* Ref.get(modelRequests)).toEqual([]);
      expect(post.title).toEqual(textDocument("Edited by hand"));
      expect(post.aiGeneratedTitle).toBe("Stuck deploy");
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("skips the model under Playwright", () =>
    Effect.gen(function* () {
      yield* seed;
      yield* Ref.set(modelReplies, ["deploy stuck on migration"]);

      yield* run.pipe(
        Effect.withConfigProvider(ConfigProvider.fromMap(new Map([["IN_PLAYWRIGHT", "true"]]))),
      );
      const post = yield* loadPost;

      expect(yield* Ref.get(modelRequests)).toEqual([]);
      expect(post.title).toEqual(textDocument(FIRST_SENTENCE));
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("skips a conversation that was deleted", () =>
    Effect.gen(function* () {
      yield* Ref.set(scheduledSyncs, []);
      yield* SummarizeImportedPost.run({ postId: "missing", userId: "user-1" }, Option.none());

      expect(yield* Ref.get(scheduledSyncs)).toEqual([]);
    }).pipe(Effect.provide(testLayer)),
  );
});
