import { describe, expect, it } from "@effect/vitest";
import { COMPACTION_SYSTEM_EVENT_KIND, ModelProvider } from "@reintersect/database";
import {
  BRUNO_MEMBER_ID,
  FABIA_MEMBER_ID,
  REINTERSECT_ORG_ID,
} from "@reintersect/database/seedIds";
import { SYSTEM_METADATA_CLOSE_TAG, SYSTEM_METADATA_OPEN_TAG } from "@reintersect/effect/utils";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Effect, HashSet, Layer, Option } from "effect";
import { HarnessSessions } from "#services/harnessSessions";
import { buildHarnessContextBlock } from "./harnessContext";
import { buildHarnessPrompt, recordHarnessPromptDelivery } from "./harnessPrompt";
import {
  appendSystemEvent,
  appendUserMessage,
  seedHarnessConversation,
} from "./harnessTestFixtures";

const CONVERSATION_ID = "harness-prompt-conversation";
const CONVERSATION = {
  id: CONVERSATION_ID,
  memberId: BRUNO_MEMBER_ID,
  organizationId: REINTERSECT_ORG_ID,
};
const CONTEXT = {
  text: `${SYSTEM_METADATA_OPEN_TAG}\nThe workspace is Reintersect.\n${SYSTEM_METADATA_CLOSE_TAG}`,
  digest: "digest-1",
};

const dbLayer = createAllDbsLayer({ seed: true });
const testLayer = Layer.mergeAll(dbLayer, HarnessSessions.Default.pipe(Layer.provide(dbLayer)));

const seed = seedHarnessConversation({
  conversationId: CONVERSATION_ID,
  conversationType: "claudeCode",
  modelProvider: ModelProvider.AnthropicClaudeCode,
  modelId: "claude-opus-5-5",
});

const cursorOf = (deliveredThrough: string | null, contextDigest: string | null) =>
  Option.some({ deliveredThrough, contextDigest });

describe("buildHarnessPrompt", () => {
  it.live("labels every author before the participants flag changes", () =>
    Effect.gen(function* () {
      yield* seed;
      yield* appendUserMessage({ conversationId: CONVERSATION_ID, text: "Fix the build" });
      yield* appendSystemEvent({
        conversationId: CONVERSATION_ID,
        kind: "summary",
        data: { summary: "The repository finished setting up." },
      });
      yield* appendSystemEvent({
        conversationId: CONVERSATION_ID,
        kind: COMPACTION_SYSTEM_EVENT_KIND,
        data: { status: "done", summary: "Earlier work", durationMs: 1 },
      });
      const last = yield* appendUserMessage({
        conversationId: CONVERSATION_ID,
        text: "Also update the docs",
        authorId: FABIA_MEMBER_ID,
      });

      const prompt = yield* buildHarnessPrompt({
        conversation: CONVERSATION,
        cursor: Option.none(),
        context: Option.some(CONTEXT),
      });

      expect(prompt.text.startsWith(CONTEXT.text)).toBe(true);
      expect(prompt.text.indexOf("Fix the build")).toBeLessThan(
        prompt.text.indexOf("The repository finished setting up."),
      );
      expect(prompt.text.indexOf("The repository finished setting up.")).toBeLessThan(
        prompt.text.indexOf("Also update the docs"),
      );
      expect(prompt.text).toContain("sender: Bruno St John");
      expect(prompt.text).toContain("sender: Fabia");
      expect(prompt.text).toContain('kind="summary"');
      expect(prompt.text).not.toContain("Earlier work");
      expect(prompt.hasInput).toBe(true);
      expect(prompt.deliveredThrough).toStrictEqual(Option.some(last));
      expect(prompt.contextDigest).toStrictEqual(Option.some(CONTEXT.digest));
    }).pipe(Effect.provide(testLayer)),
  );

  it.live("sends only what came after the cursor and leaves unchanged context out", () =>
    Effect.gen(function* () {
      yield* seed;

      const first = yield* appendUserMessage({ conversationId: CONVERSATION_ID, text: "First" });
      const second = yield* appendUserMessage({ conversationId: CONVERSATION_ID, text: "Second" });

      const prompt = yield* buildHarnessPrompt({
        conversation: CONVERSATION,
        cursor: cursorOf(first, CONTEXT.digest),
        context: Option.some(CONTEXT),
      });

      expect(prompt.text).toBe(
        `${SYSTEM_METADATA_OPEN_TAG}\nsender: Bruno St John\n${SYSTEM_METADATA_CLOSE_TAG}\n\nSecond`,
      );
      expect(prompt.deliveredThrough).toStrictEqual(Option.some(second));
      expect(prompt.contextDigest).toStrictEqual(Option.none());
    }).pipe(Effect.provide(testLayer)),
  );

  it.live("refreshes requester details in a resumed session even without memory", () =>
    Effect.gen(function* () {
      yield* seed;

      const previous = yield* appendUserMessage({ conversationId: CONVERSATION_ID, text: "First" });
      const context = {
        workspace: { id: REINTERSECT_ORG_ID, name: "Reintersect" },
        promptSuffix: "",
        memoryBlock: Option.none<string>(),
      };
      const initial = Option.getOrThrow(
        buildHarnessContextBlock({
          ...context,
          memberId: BRUNO_MEMBER_ID,
          user: {
            id: "user-1",
            firstName: "Bruno",
            lastName: "St John",
            email: "bruno@example.com",
          },
        }),
      );
      const next = buildHarnessContextBlock({
        ...context,
        memberId: FABIA_MEMBER_ID,
        user: { id: "user-2", firstName: "Fabia", lastName: "Becaus", email: "fabia@example.com" },
      });

      yield* appendUserMessage({
        conversationId: CONVERSATION_ID,
        text: "My request",
        authorId: FABIA_MEMBER_ID,
      });

      const prompt = yield* buildHarnessPrompt({
        conversation: CONVERSATION,
        cursor: cursorOf(previous, initial.digest),
        context: next,
      });

      expect(prompt.text).toContain("Requesting user: Fabia Becaus");
      expect(prompt.text).toContain(`Requesting member ID: ${FABIA_MEMBER_ID}`);
      expect(prompt.text).toContain("sender: Fabia");
      expect(prompt.text).toContain("My request");
      expect(prompt.text).not.toContain("Bruno");
      expect(prompt.contextDigest).toStrictEqual(Option.map(next, ({ digest }) => digest));
    }).pipe(Effect.provide(testLayer)),
  );

  it.live("has no input when nothing new arrived, unless a prefix leads the prompt", () =>
    Effect.gen(function* () {
      yield* seed;

      const only = yield* appendUserMessage({ conversationId: CONVERSATION_ID, text: "Done" });

      const empty = yield* buildHarnessPrompt({
        conversation: CONVERSATION,
        cursor: cursorOf(only, null),
        context: Option.none(),
      });
      const prefixed = yield* buildHarnessPrompt({
        conversation: CONVERSATION,
        cursor: cursorOf(only, null),
        context: Option.some(CONTEXT),
        prefix: "You asked the member which file. They answered: notes.md",
      });

      expect(empty).toStrictEqual({
        text: "",
        hasInput: false,
        since: Option.some(only),
        deliveredThrough: Option.none(),
        contextDigest: Option.none(),
        eventIds: [],
      });
      expect(prefixed.hasInput).toBe(true);
      expect(prefixed.text).toBe(
        `You asked the member which file. They answered: notes.md\n\n${CONTEXT.text}`,
      );
      expect(prefixed.deliveredThrough).toStrictEqual(Option.none());
    }).pipe(Effect.provide(testLayer)),
  );

  it.live("sends the fallback only when nothing new arrived", () =>
    Effect.gen(function* () {
      yield* seed;

      const first = yield* appendUserMessage({ conversationId: CONVERSATION_ID, text: "First" });

      const idle = yield* buildHarnessPrompt({
        conversation: CONVERSATION,
        cursor: cursorOf(first, null),
        context: Option.none(),
        fallback: "Continue from where you stopped.",
      });

      yield* appendUserMessage({ conversationId: CONVERSATION_ID, text: "Second" });

      const busy = yield* buildHarnessPrompt({
        conversation: CONVERSATION,
        cursor: cursorOf(first, null),
        context: Option.none(),
        fallback: "Continue from where you stopped.",
      });

      expect(idle.text).toBe("Continue from where you stopped.");
      expect(idle.hasInput).toBe(true);
      expect(busy.text).toBe(
        `${SYSTEM_METADATA_OPEN_TAG}\nsender: Bruno St John\n${SYSTEM_METADATA_CLOSE_TAG}\n\nSecond`,
      );
    }).pipe(Effect.provide(testLayer)),
  );
});

describe("recordHarnessPromptDelivery", () => {
  it.live("advances the cursor and stores the digest only for what the prompt carried", () =>
    Effect.gen(function* () {
      const sessions = yield* HarnessSessions;

      yield* seed;
      yield* sessions.create({ conversationId: CONVERSATION_ID, instructions: "", toolSpecs: [] });
      yield* recordHarnessPromptDelivery({
        conversationId: CONVERSATION_ID,
        prompt: {
          text: "Hello",
          hasInput: true,
          since: Option.none(),
          deliveredThrough: Option.some("sort-1"),
          contextDigest: Option.some("digest-1"),
          eventIds: [],
        },
        steered: HashSet.empty(),
      });
      yield* recordHarnessPromptDelivery({
        conversationId: CONVERSATION_ID,
        prompt: {
          text: "Again",
          hasInput: true,
          since: Option.some("sort-1"),
          deliveredThrough: Option.some("sort-2"),
          contextDigest: Option.none(),
          eventIds: [],
        },
        steered: HashSet.empty(),
      });

      const row = yield* sessions.load(CONVERSATION_ID).pipe(Effect.map(Option.getOrThrow));

      expect(row.deliveredThrough).toBe("sort-2");
      expect(row.contextDigest).toBe("digest-1");
    }).pipe(Effect.provide(testLayer)),
  );

  it.live("counts steered messages as delivered up to the first event the harness never got", () =>
    Effect.gen(function* () {
      const sessions = yield* HarnessSessions;

      yield* seed;
      yield* sessions.create({ conversationId: CONVERSATION_ID, instructions: "", toolSpecs: [] });

      const sent = yield* appendUserMessage({ conversationId: CONVERSATION_ID, text: "Start" });
      const prompt = yield* buildHarnessPrompt({
        conversation: CONVERSATION,
        cursor: Option.none(),
        context: Option.none(),
      });
      const steered = yield* appendUserMessage({ conversationId: CONVERSATION_ID, text: "Steer" });
      yield* appendSystemEvent({
        conversationId: CONVERSATION_ID,
        kind: "summary",
        data: { summary: "A repository finished setting up." },
      });
      const later = yield* appendUserMessage({ conversationId: CONVERSATION_ID, text: "Later" });

      yield* recordHarnessPromptDelivery({
        conversationId: CONVERSATION_ID,
        prompt,
        steered: HashSet.make(steered, later),
      });

      const row = yield* sessions.load(CONVERSATION_ID).pipe(Effect.map(Option.getOrThrow));

      expect(prompt.deliveredThrough).toStrictEqual(Option.some(sent));
      expect(row.deliveredThrough).toBe(steered);
    }).pipe(Effect.provide(testLayer)),
  );
});
