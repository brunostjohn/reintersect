import type { Hunk } from "@pierre/diffs";
import type { CodingReviewCommit, CodingReviewFileSummary } from "@reintersect/effect/codingReview";
import type { StoryZeroMutation } from "$lib/components/agents/storyZero";
import type { ReviewComment } from "./types.ts";
import { parsePatchFiles } from "@pierre/diffs";
import { Schema } from "effect";
import { STORY_CONVERSATION_ID } from "$lib/components/agents/panel/panelStoryFixtures";

export const REVIEW_STORY_PATCH =
  'diff --git a/apps/background-jobs/src/ai/compaction/summarize.test.ts b/apps/background-jobs/src/ai/compaction/summarize.test.ts\nindex 922a888..4664432 100644\n--- a/apps/background-jobs/src/ai/compaction/summarize.test.ts\n+++ b/apps/background-jobs/src/ai/compaction/summarize.test.ts\n@@ -1,5 +1,7 @@\n import type { CompactionRequest } from "./types";\n import { describe, expect, it } from "@effect/vitest";\n+import { ModelProvider } from "@reintersect/database";\n+import { claudeCodeProviderOptions } from "@reintersect/effect/ai";\n import { PosthogService } from "@reintersect/effect/services";\n import { AiObservabilityTestLayer, UserModelCredentials } from "@reintersect/effect/testing";\n import { jsonSchema, simulateReadableStream, tool } from "ai";\n@@ -62,4 +64,31 @@ describe("summarizeCompaction on the live request", () => {\n       expect(lastCall()?.system).toContain("Summarize");\n     }),\n   );\n+\n+  it.effect("preserves the live Claude request\'s reasoning and provider options", () =>\n+    Effect.gen(function* () {\n+      mocks.state.reply = "<summary>\\nThe summary.\\n</summary>";\n+\n+      yield* summarize(\n+        {\n+          live: {\n+            ...liveRequest(ModelProvider.Anthropic),\n+            reasoning: undefined,\n+            providerOptions: {\n+              openai: { promptCacheKey: "chat-1" },\n+              ...claudeCodeProviderOptions("max"),\n+            },\n+          },\n+        },\n+        conversation,\n+      );\n+      const call = lastCall();\n+\n+      expect(call?.reasoning).toBeUndefined();\n+      expect(call?.providerOptions).toStrictEqual({\n+        openai: { promptCacheKey: "chat-1" },\n+        anthropic: { effort: "max", thinking: { type: "adaptive" } },\n+      });\n+    }),\n+  );\n });\ndiff --git a/docs/packages/effect.mdx b/docs/packages/effect.mdx\nindex 0879ff4..ab56c1c 100644\n--- a/docs/packages/effect.mdx\n+++ b/docs/packages/effect.mdx\n@@ -4,4 +4,4 @@ Shared Effect services.\n \n ## Adapters\n \n-The Claude adapter maps requests.\n+The Claude adapter maps requests and carries provider options through compaction.\ndiff --git a/packages/effect/src/ai/adapters/claudeCode/index.ts b/packages/effect/src/ai/adapters/claudeCode/index.ts\nindex c791e1a..76678ff 100644\n--- a/packages/effect/src/ai/adapters/claudeCode/index.ts\n+++ b/packages/effect/src/ai/adapters/claudeCode/index.ts\n@@ -1,9 +1,11 @@\n import type { ModelRequest } from "./types";\n import { Effect } from "effect";\n+import { claudeCodeProviderOptions } from "./providerOptions";\n \n export const toProviderRequest = (request: ModelRequest) =>\n   Effect.succeed({\n     model: request.modelId,\n-    reasoning: request.reasoning ?? "medium",\n+    reasoning: request.reasoning,\n     maxTokens: request.maxTokens,\n+    providerOptions: claudeCodeProviderOptions(request.effort),\n   });\ndiff --git a/packages/effect/src/ai/adapters/claudeCode/legacyHeaders.ts b/packages/effect/src/ai/adapters/claudeCode/legacyHeaders.ts\ndeleted file mode 100644\nindex 7da7a6a..0000000\n--- a/packages/effect/src/ai/adapters/claudeCode/legacyHeaders.ts\n+++ /dev/null\n@@ -1 +0,0 @@\n-export const LEGACY_HEADERS = { "x-legacy": "1" };\ndiff --git a/packages/effect/src/ai/adapters/claudeCode/providerOptions.ts b/packages/effect/src/ai/adapters/claudeCode/providerOptions.ts\nnew file mode 100644\nindex 0000000..86a63ae\n--- /dev/null\n+++ b/packages/effect/src/ai/adapters/claudeCode/providerOptions.ts\n@@ -0,0 +1,5 @@\n+import type { ReasoningEffort } from "./types";\n+\n+export const claudeCodeProviderOptions = (effort: ReasoningEffort) => ({\n+  anthropic: { effort, thinking: { type: "adaptive" as const } },\n+});\n';

export const REVIEW_STORY_LARGE_FILES = 2000;

const STATUS_BY_CHANGE = {
  new: "added",
  deleted: "deleted",
  change: "modified",
  "rename-pure": "renamed",
  "rename-changed": "renamed",
} as const;

const sum = (hunks: ReadonlyArray<Hunk>, pick: (hunk: Hunk) => number) =>
  hunks.reduce((total, hunk) => total + pick(hunk), 0);

export const storyHash = (text: string) =>
  [...text]
    .reduce((hash, character) => (hash * 31 + character.charCodeAt(0)) % 4_294_967_291, 7)
    .toString(16)
    .padStart(8, "0");

export const storyPatchSections = (patch: string) =>
  patch.split(/^(?=diff --git )/mu).filter((section) => section.startsWith("diff --git "));

export const storyFileSummary = (section: string): CodingReviewFileSummary => {
  const [diff] = parsePatchFiles(section, storyHash(section)).flatMap(({ files }) => files);

  if (diff === undefined) throw new Error("story patch section did not parse");

  return {
    path: diff.name,
    previousPath: diff.prevName ?? null,
    status: STATUS_BY_CHANGE[diff.type],
    binary: section.includes("\nBinary files ") || section.includes("\nGIT binary patch"),
    additions: sum(diff.hunks, (hunk) => hunk.additionLines),
    deletions: sum(diff.hunks, (hunk) => hunk.deletionLines),
    lines: sum(diff.hunks, (hunk) => hunk.unifiedLineCount),
    bytes: new TextEncoder().encode(section).length,
    hash: storyHash(section),
  };
};

export const storyLargePatch = (count: number) =>
  Array.from({ length: count }, (_, index) => {
    const path = `packages/generated/src/module-${String(index).padStart(4, "0")}.ts`;

    return `diff --git a/${path} b/${path}\nindex 1111111..2222222 100644\n--- a/${path}\n+++ b/${path}\n@@ -1,3 +1,4 @@\n export const id = ${index};\n-export const label = "module ${index}";\n+export const label = "Module ${index}";\n+export const order = ${index * 2};\n export default id;\n`;
  }).join("");

export const REVIEW_STORY_CONTENTS: Readonly<
  Record<string, { readonly oldContents: string | null; readonly newContents: string | null }>
> = {
  "apps/background-jobs/src/ai/compaction/summarize.test.ts": {
    oldContents:
      'import type { CompactionRequest } from "./types";\nimport { describe, expect, it } from "@effect/vitest";\nimport { PosthogService } from "@reintersect/effect/services";\nimport { AiObservabilityTestLayer, UserModelCredentials } from "@reintersect/effect/testing";\nimport { jsonSchema, simulateReadableStream, tool } from "ai";\nimport { Effect, Layer } from "effect";\nimport { summarize } from "./summarize";\n\nconst conversation = { id: "chat-1", memberId: "member-1" };\n\nconst mocks = {\n  state: { reply: "<summary>\\nThe summary.\\n</summary>" },\n};\n\nconst lastCall = () => mocks.calls.at(-1);\n\nconst fixture1 = { id: "turn-1", role: "user", text: "Message 1" };\nconst fixture2 = { id: "turn-2", role: "user", text: "Message 2" };\nconst fixture3 = { id: "turn-3", role: "user", text: "Message 3" };\nconst fixture4 = { id: "turn-4", role: "user", text: "Message 4" };\nconst fixture5 = { id: "turn-5", role: "user", text: "Message 5" };\nconst fixture6 = { id: "turn-6", role: "user", text: "Message 6" };\nconst fixture7 = { id: "turn-7", role: "user", text: "Message 7" };\nconst fixture8 = { id: "turn-8", role: "user", text: "Message 8" };\nconst fixture9 = { id: "turn-9", role: "user", text: "Message 9" };\nconst fixture10 = { id: "turn-10", role: "user", text: "Message 10" };\nconst fixture11 = { id: "turn-11", role: "user", text: "Message 11" };\nconst fixture12 = { id: "turn-12", role: "user", text: "Message 12" };\nconst fixture13 = { id: "turn-13", role: "user", text: "Message 13" };\nconst fixture14 = { id: "turn-14", role: "user", text: "Message 14" };\nconst fixture15 = { id: "turn-15", role: "user", text: "Message 15" };\nconst fixture16 = { id: "turn-16", role: "user", text: "Message 16" };\nconst fixture17 = { id: "turn-17", role: "user", text: "Message 17" };\nconst fixture18 = { id: "turn-18", role: "user", text: "Message 18" };\nconst fixture19 = { id: "turn-19", role: "user", text: "Message 19" };\nconst fixture20 = { id: "turn-20", role: "user", text: "Message 20" };\nconst fixture21 = { id: "turn-21", role: "user", text: "Message 21" };\nconst fixture22 = { id: "turn-22", role: "user", text: "Message 22" };\nconst fixture23 = { id: "turn-23", role: "user", text: "Message 23" };\nconst fixture24 = { id: "turn-24", role: "user", text: "Message 24" };\nconst fixture25 = { id: "turn-25", role: "user", text: "Message 25" };\nconst fixture26 = { id: "turn-26", role: "user", text: "Message 26" };\nconst fixture27 = { id: "turn-27", role: "user", text: "Message 27" };\nconst fixture28 = { id: "turn-28", role: "user", text: "Message 28" };\nconst fixture29 = { id: "turn-29", role: "user", text: "Message 29" };\nconst fixture30 = { id: "turn-30", role: "user", text: "Message 30" };\nconst fixture31 = { id: "turn-31", role: "user", text: "Message 31" };\nconst fixture32 = { id: "turn-32", role: "user", text: "Message 32" };\nconst fixture33 = { id: "turn-33", role: "user", text: "Message 33" };\nconst fixture34 = { id: "turn-34", role: "user", text: "Message 34" };\nconst fixture35 = { id: "turn-35", role: "user", text: "Message 35" };\nconst fixture36 = { id: "turn-36", role: "user", text: "Message 36" };\nconst fixture37 = { id: "turn-37", role: "user", text: "Message 37" };\nconst fixture38 = { id: "turn-38", role: "user", text: "Message 38" };\nconst fixture39 = { id: "turn-39", role: "user", text: "Message 39" };\n\ndescribe("summarizeCompaction on the live request", () => {\n  it.effect("keeps the system prompt", () =>\n    Effect.gen(function* () {\n      yield* summarize({ live: liveRequest("openai") }, conversation);\n\n      expect(lastCall()?.system).toContain("Summarize");\n    }),\n  );\n});\n',
    newContents:
      'import type { CompactionRequest } from "./types";\nimport { describe, expect, it } from "@effect/vitest";\nimport { ModelProvider } from "@reintersect/database";\nimport { claudeCodeProviderOptions } from "@reintersect/effect/ai";\nimport { PosthogService } from "@reintersect/effect/services";\nimport { AiObservabilityTestLayer, UserModelCredentials } from "@reintersect/effect/testing";\nimport { jsonSchema, simulateReadableStream, tool } from "ai";\nimport { Effect, Layer } from "effect";\nimport { summarize } from "./summarize";\n\nconst conversation = { id: "chat-1", memberId: "member-1" };\n\nconst mocks = {\n  state: { reply: "<summary>\\nThe summary.\\n</summary>" },\n};\n\nconst lastCall = () => mocks.calls.at(-1);\n\nconst fixture1 = { id: "turn-1", role: "user", text: "Message 1" };\nconst fixture2 = { id: "turn-2", role: "user", text: "Message 2" };\nconst fixture3 = { id: "turn-3", role: "user", text: "Message 3" };\nconst fixture4 = { id: "turn-4", role: "user", text: "Message 4" };\nconst fixture5 = { id: "turn-5", role: "user", text: "Message 5" };\nconst fixture6 = { id: "turn-6", role: "user", text: "Message 6" };\nconst fixture7 = { id: "turn-7", role: "user", text: "Message 7" };\nconst fixture8 = { id: "turn-8", role: "user", text: "Message 8" };\nconst fixture9 = { id: "turn-9", role: "user", text: "Message 9" };\nconst fixture10 = { id: "turn-10", role: "user", text: "Message 10" };\nconst fixture11 = { id: "turn-11", role: "user", text: "Message 11" };\nconst fixture12 = { id: "turn-12", role: "user", text: "Message 12" };\nconst fixture13 = { id: "turn-13", role: "user", text: "Message 13" };\nconst fixture14 = { id: "turn-14", role: "user", text: "Message 14" };\nconst fixture15 = { id: "turn-15", role: "user", text: "Message 15" };\nconst fixture16 = { id: "turn-16", role: "user", text: "Message 16" };\nconst fixture17 = { id: "turn-17", role: "user", text: "Message 17" };\nconst fixture18 = { id: "turn-18", role: "user", text: "Message 18" };\nconst fixture19 = { id: "turn-19", role: "user", text: "Message 19" };\nconst fixture20 = { id: "turn-20", role: "user", text: "Message 20" };\nconst fixture21 = { id: "turn-21", role: "user", text: "Message 21" };\nconst fixture22 = { id: "turn-22", role: "user", text: "Message 22" };\nconst fixture23 = { id: "turn-23", role: "user", text: "Message 23" };\nconst fixture24 = { id: "turn-24", role: "user", text: "Message 24" };\nconst fixture25 = { id: "turn-25", role: "user", text: "Message 25" };\nconst fixture26 = { id: "turn-26", role: "user", text: "Message 26" };\nconst fixture27 = { id: "turn-27", role: "user", text: "Message 27" };\nconst fixture28 = { id: "turn-28", role: "user", text: "Message 28" };\nconst fixture29 = { id: "turn-29", role: "user", text: "Message 29" };\nconst fixture30 = { id: "turn-30", role: "user", text: "Message 30" };\nconst fixture31 = { id: "turn-31", role: "user", text: "Message 31" };\nconst fixture32 = { id: "turn-32", role: "user", text: "Message 32" };\nconst fixture33 = { id: "turn-33", role: "user", text: "Message 33" };\nconst fixture34 = { id: "turn-34", role: "user", text: "Message 34" };\nconst fixture35 = { id: "turn-35", role: "user", text: "Message 35" };\nconst fixture36 = { id: "turn-36", role: "user", text: "Message 36" };\nconst fixture37 = { id: "turn-37", role: "user", text: "Message 37" };\nconst fixture38 = { id: "turn-38", role: "user", text: "Message 38" };\nconst fixture39 = { id: "turn-39", role: "user", text: "Message 39" };\n\ndescribe("summarizeCompaction on the live request", () => {\n  it.effect("keeps the system prompt", () =>\n    Effect.gen(function* () {\n      yield* summarize({ live: liveRequest("openai") }, conversation);\n\n      expect(lastCall()?.system).toContain("Summarize");\n    }),\n  );\n\n  it.effect("preserves the live Claude request\'s reasoning and provider options", () =>\n    Effect.gen(function* () {\n      mocks.state.reply = "<summary>\\nThe summary.\\n</summary>";\n\n      yield* summarize(\n        {\n          live: {\n            ...liveRequest(ModelProvider.Anthropic),\n            reasoning: undefined,\n            providerOptions: {\n              openai: { promptCacheKey: "chat-1" },\n              ...claudeCodeProviderOptions("max"),\n            },\n          },\n        },\n        conversation,\n      );\n      const call = lastCall();\n\n      expect(call?.reasoning).toBeUndefined();\n      expect(call?.providerOptions).toStrictEqual({\n        openai: { promptCacheKey: "chat-1" },\n        anthropic: { effort: "max", thinking: { type: "adaptive" } },\n      });\n    }),\n  );\n});\n',
  },
  "docs/packages/effect.mdx": {
    oldContents:
      "# Effect\n\nShared Effect services.\n\n## Adapters\n\nThe Claude adapter maps requests.\n",
    newContents:
      "# Effect\n\nShared Effect services.\n\n## Adapters\n\nThe Claude adapter maps requests and carries provider options through compaction.\n",
  },
  "packages/effect/src/ai/adapters/claudeCode/index.ts": {
    oldContents:
      'import type { ModelRequest } from "./types";\nimport { Effect } from "effect";\n\nexport const toProviderRequest = (request: ModelRequest) =>\n  Effect.succeed({\n    model: request.modelId,\n    reasoning: request.reasoning ?? "medium",\n    maxTokens: request.maxTokens,\n  });\n',
    newContents:
      'import type { ModelRequest } from "./types";\nimport { Effect } from "effect";\nimport { claudeCodeProviderOptions } from "./providerOptions";\n\nexport const toProviderRequest = (request: ModelRequest) =>\n  Effect.succeed({\n    model: request.modelId,\n    reasoning: request.reasoning,\n    maxTokens: request.maxTokens,\n    providerOptions: claudeCodeProviderOptions(request.effort),\n  });\n',
  },
};

export const REVIEW_STORY_COMMITS: ReadonlyArray<CodingReviewCommit> = [
  {
    sha: "9f2c4e1a7b3d5c6e8f0a1b2c3d4e5f6a7b8c9d0e",
    shortSha: "9f2c4e1",
    subject: "fix(compaction): keep Claude provider options on the live request",
  },
  {
    sha: "1a2b3c4d5e6f7a8b9c0d1e2f3a4b5c6d7e8f9a0b",
    shortSha: "1a2b3c4",
    subject: "refactor(effect): move provider options into their own module",
  },
];

export const STORY_REVIEW_COMMENT: ReviewComment = {
  id: "review-comment-story",
  conversationId: STORY_CONVERSATION_ID,
  path: "apps/background-jobs/src/ai/compaction/summarize.test.ts",
  side: "additions",
  startLine: 3,
  endLine: 3,
  excerpt: ['import { ModelProvider } from "@reintersect/database";'],
  body: "Import this from the browser entry so the test doesn't pull in Prisma.",
};

const isAddedComment = Schema.is(
  Schema.Struct({
    id: Schema.String,
    conversationId: Schema.String,
    path: Schema.String,
    side: Schema.Literal("additions", "deletions"),
    startLine: Schema.Number,
    endLine: Schema.Number,
    excerpt: Schema.Array(Schema.String),
    body: Schema.String,
  }),
);

const isCommentEdit = Schema.is(Schema.Struct({ id: Schema.String, body: Schema.String }));

const isCommentRemoval = Schema.is(Schema.Struct({ ids: Schema.Array(Schema.String) }));

export const storyReviewComments = (
  comments: ReadonlyArray<ReviewComment>,
  { mutatorName, args }: StoryZeroMutation,
): ReadonlyArray<ReviewComment> => {
  if (mutatorName === "reviewComment.add" && isAddedComment(args)) return [...comments, args];

  if (mutatorName === "reviewComment.edit" && isCommentEdit(args)) {
    return comments.map((comment) =>
      comment.id === args.id ? { ...comment, body: args.body } : comment,
    );
  }

  if (mutatorName === "reviewComment.remove" && isCommentRemoval(args)) {
    return comments.filter(({ id }) => !args.ids.includes(id));
  }

  return comments;
};
