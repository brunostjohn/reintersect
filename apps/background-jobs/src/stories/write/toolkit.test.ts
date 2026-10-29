import type { StoryGate } from "@reintersect/effect/schema";
import type {
  StoryMemoryFacts,
  StoryReadDraft,
  StoryReadFacts,
  StoryReadScope,
  StoryReadStoryFacts,
} from "#stories/write/loopTypes";
import { describe, expect, it } from "@effect/vitest";
import { circleAgentReader } from "@reintersect/database/circleAgent";
import { tool } from "@reintersect/effect/ai";
import { agentChatStoryGate, memberStoryGate, StoryAudience } from "@reintersect/effect/schema";
import { Array, Effect, HashMap, Option, Runtime, Schema } from "effect";
import { NO_READ_CONTENT } from "#stories/write/discordContent";
import { STORY_WRITER_TOOLS_SECTION } from "#stories/write/instructions";
import { callSegmentKey } from "#stories/write/readCallFacts";
import { applyMemories } from "#stories/write/readMemories";
import {
  applyConversationList,
  applySearch,
  EMPTY_READ_FACTS,
  UNREADABLE_READ,
} from "#stories/write/readRecords";
import {
  applyStoryList,
  applyStoryRead,
  OWN_STORY_READ,
  storyListContent,
  storyReadContent,
} from "#stories/write/readStories";
import {
  applyCallText,
  applyCircleChat,
  applyContainerOnly,
  applyConversationRead,
} from "#stories/write/readThreads";
import { makeStoryEvidenceRegistry, nextEvidenceNumber } from "#stories/write/registry";
import {
  CIRCLE_GATE,
  DEFAULT_EVIDENCE,
  evidenceMap,
  gatePass,
  PAIR_GATE,
  utc,
} from "#stories/write/testFixtures";
import { checkedReadTool, citableSearchInput, STORY_READ_TOOL_NAMES } from "#stories/write/toolkit";
import { StoryPass } from "#stories/write/types";
import { storyWriterAccess } from "#stories/write/writerAccess";

const AT = utc("2026-10-23T09:00:00.000Z");

const ORG = "org-1";

const facts = (ref: string, overrides: Partial<StoryReadFacts> = {}): StoryReadFacts => ({
  kind: "message",
  provenance: { kind: "reply", ref, quote: null },
  gate: null,
  at: AT,
  authorMemberId: "member_a",
  sourceKey: "conv:post_open",
  phase: null,
  ...overrides,
});

const privateFacts = (ref: string) =>
  facts(ref, {
    gate: CIRCLE_GATE,
    provenance: { kind: "reply", ref, quote: null, gate: CIRCLE_GATE },
  });

const segmentDraft = (seq: number): StoryReadDraft => ({
  kind: "callSegment",
  provenance: { kind: "post", ref: `segment_${seq}`, quote: null },
  gate: null,
  at: AT,
  authorMemberId: null,
  sourceKey: "call:call_1",
  excerpt: `Segment ${seq} says the launch moved.`,
  phase: null,
});

const makeScope = (covered: (gate: StoryGate | null) => boolean = (gate) => gate === null) =>
  Effect.map(
    makeStoryEvidenceRegistry(evidenceMap(DEFAULT_EVIDENCE)),
    (registry): StoryReadScope => ({ covered, registry }),
  );

const circleRef = (id: string) => ({ id, name: id, slug: id, emoji: "" });

const EXECUTE_OPTIONS = { toolCallId: "call_1", messages: [], context: {} };

describe("storyWriterAccess", () => {
  const access = (
    audience: StoryAudience,
    pass: StoryPass = StoryPass.Audience(),
    circleSealed = false,
  ) => storyWriterAccess({ organizationId: ORG, audience, pass, circleSealed });

  it("offers read tools only to workspace and safe circle audience passes", () => {
    expect(access(StoryAudience.Workspace()).reader).toStrictEqual(
      Option.some(circleAgentReader({ orgId: ORG })),
    );
    expect(access(StoryAudience.Gated({ gate: CIRCLE_GATE })).reader).toStrictEqual(
      Option.some(circleAgentReader({ orgId: ORG, grantCircleId: "team_private" })),
    );
    expect(
      access(StoryAudience.Gated({ gate: CIRCLE_GATE }), StoryPass.Audience(), true).reader,
    ).toStrictEqual(Option.none());
    expect(access(StoryAudience.Gated({ gate: PAIR_GATE })).reader).toStrictEqual(Option.none());
    expect(
      access(StoryAudience.Gated({ gate: agentChatStoryGate("chat_1") })).reader,
    ).toStrictEqual(Option.none());
    expect(access(StoryAudience.Gated({ gate: memberStoryGate("member_a") })).reader).toStrictEqual(
      Option.none(),
    );
    expect(access(StoryAudience.Workspace(), gatePass).reader).toStrictEqual(Option.none());
  });

  it("turns AI privacy on for pair, agent chat and member passes only", () => {
    expect(access(StoryAudience.Workspace()).privacy).toBe(false);
    expect(access(StoryAudience.Gated({ gate: CIRCLE_GATE })).privacy).toBe(false);
    expect(access(StoryAudience.Gated({ gate: PAIR_GATE })).privacy).toBe(true);
    expect(access(StoryAudience.Gated({ gate: agentChatStoryGate("chat_1") })).privacy).toBe(true);
    expect(access(StoryAudience.Gated({ gate: memberStoryGate("member_a") })).privacy).toBe(true);
    expect(access(StoryAudience.Workspace(), StoryPass.Gate({ gate: PAIR_GATE })).privacy).toBe(
      true,
    );
    expect(access(StoryAudience.Workspace(), gatePass).privacy).toBe(false);
  });
});

describe("makeStoryEvidenceRegistry", () => {
  it.effect("numbers new entries after the newest e key and reuses keys for known records", () =>
    Effect.gen(function* () {
      const registry = yield* makeStoryEvidenceRegistry(evidenceMap(DEFAULT_EVIDENCE));

      const fresh = yield* registry.register({ ...facts("reply_new"), excerpt: "New reply." });
      const again = yield* registry.register({ ...facts("reply_new"), excerpt: "Read twice." });
      const known = yield* registry.register({
        ...facts("post_e1", { provenance: { kind: "post", ref: "post_e1", quote: null } }),
        excerpt: "The launch moved to Friday.",
      });
      const entries = yield* registry.evidence;

      expect([fresh, again, known]).toStrictEqual(["e6", "e6", "e1"]);
      expect(entries.get("e6")).toStrictEqual({
        ...facts("reply_new"),
        excerpt: "New reply.",
        key: "e6",
      });
      expect(entries.size).toBe(DEFAULT_EVIDENCE.length + 1);
    }),
  );

  it("starts at e1 without new evidence and skips anchor keys", () => {
    expect(nextEvidenceNumber([])).toBe(1);
    expect(nextEvidenceNumber(["a1", "a7"])).toBe(1);
    expect(nextEvidenceNumber(["e2", "e10", "a3"])).toBe(11);
  });
});

describe("applySearch", () => {
  it.effect("keys covered records, drops records from circles the pass doesn't cover", () =>
    Effect.gen(function* () {
      const scope = yield* makeScope();

      const output = yield* applySearch({
        input: { query: "launch" },
        scope,
        facts: {
          ...EMPTY_READ_FACTS,
          circles: HashMap.fromIterable([
            ["team_public", null],
            ["team_private", CIRCLE_GATE],
          ]),
          messages: HashMap.fromIterable([
            ["reply_open", facts("reply_open")],
            ["reply_secret", privateFacts("reply_secret")],
          ]),
          segments: HashMap.fromIterable([[callSegmentKey("call_1", 4), segmentDraft(4)]]),
        },
        output: {
          hasMore: false,
          results: [
            {
              kind: "reply",
              id: "reply_open",
              circle: circleRef("team_public"),
              excerpt: "The launch moved to Friday.",
            },
            {
              kind: "reply",
              id: "reply_secret",
              circle: circleRef("team_private"),
              excerpt: "The private circle wants a delay.",
            },
            {
              kind: "reply",
              id: "reply_agent",
              circle: circleRef("team_public"),
              excerpt: "An agent answer.",
            },
            {
              kind: "call",
              id: "call_1",
              circle: circleRef("team_public"),
              segmentSeq: 4,
              excerpt: "x",
            },
            { kind: "person", id: "member_b", name: "Bo", subtitle: null, url: "https://x" },
            { kind: "file", id: "file_1", fileName: "plan.pdf" },
          ],
        },
      });
      const entries = yield* scope.registry.evidence;

      expect(output).toStrictEqual({
        hasMore: false,
        results: [
          {
            kind: "reply",
            id: "reply_open",
            circle: circleRef("team_public"),
            excerpt: "The launch moved to Friday.",
            evidence: "e6",
          },
          {
            kind: "reply",
            id: "reply_agent",
            circle: circleRef("team_public"),
            excerpt: "An agent answer.",
          },
          {
            kind: "call",
            id: "call_1",
            circle: circleRef("team_public"),
            segmentSeq: 4,
            excerpt: "x",
            evidence: "e7",
          },
          { kind: "person", id: "member_b", name: "Bo", subtitle: null, url: "https://x" },
        ],
      });
      expect(JSON.stringify(output)).not.toContain("private circle");
      expect(entries.get("e6")?.excerpt).toBe("The launch moved to Friday.");
      expect(entries.get("e7")).toStrictEqual({ ...segmentDraft(4), key: "e7" });
      expect(entries.size).toBe(DEFAULT_EVIDENCE.length + 2);
    }),
  );

  it("asks the search only for kinds a story can cite or place", () => {
    expect(citableSearchInput({ query: "launch" })).toStrictEqual({
      query: "launch",
      kinds: ["conversation", "reply", "decision", "call", "circle", "person"],
    });
    expect(citableSearchInput({ query: "launch", kinds: ["file", "decision"] })).toStrictEqual({
      query: "launch",
      kinds: ["decision"],
    });
    expect(citableSearchInput({ query: "launch", kinds: ["file"] })).toStrictEqual({
      query: "launch",
      kinds: ["conversation", "reply", "decision", "call", "circle", "person"],
    });
  });
});

describe("applyConversationList", () => {
  it.effect("keys a conversation by its card and drops uncovered circles", () =>
    Effect.gen(function* () {
      const scope = yield* makeScope();
      const card = { phase: "doing", whereStands: "Ana is shipping it.", waitingWhy: null };

      const output = yield* applyConversationList({
        input: {},
        scope,
        facts: {
          ...EMPTY_READ_FACTS,
          circles: HashMap.fromIterable([
            ["team_public", null],
            ["team_private", CIRCLE_GATE],
          ]),
          cards: HashMap.fromIterable([
            ["post_open", facts("post_open", { kind: "cardLine", phase: "doing" })],
          ]),
        },
        output: {
          hasMore: false,
          conversations: [
            {
              id: "post_open",
              title: "Launch",
              summary: null,
              circle: circleRef("team_public"),
              card,
            },
            {
              id: "post_secret",
              title: "Delay",
              summary: null,
              circle: circleRef("team_private"),
              card,
            },
          ],
        },
      });
      const entries = yield* scope.registry.evidence;

      expect(output).toStrictEqual({
        hasMore: false,
        conversations: [
          {
            id: "post_open",
            title: "Launch",
            summary: null,
            circle: circleRef("team_public"),
            card,
            evidence: "e6",
          },
        ],
      });
      expect(entries.get("e6")?.excerpt).toBe(
        "Launch. Phase: doing. Where it stands: Ana is shipping it.",
      );
    }),
  );
});

describe("applyConversationRead", () => {
  const read = {
    id: "post_open",
    kind: "post",
    title: "Launch",
    content: "We should ship on Friday.",
    authorName: "Ana",
    messages: [
      { id: "reply_ana", role: "person", content: "The build is ready.", attachments: [] },
      { id: "reply_agent", role: "agent", content: "Here is a summary.", attachments: [] },
    ],
    decision: { id: "decision_1", title: "Ship Friday", summary: "We ship Friday." },
    card: null,
  };

  it.effect("keys the opening post, person replies and the Decision", () =>
    Effect.gen(function* () {
      const scope = yield* makeScope();

      const output = yield* applyConversationRead({
        input: { conversationId: "post_open" },
        output: read,
        scope,
        facts: {
          ...EMPTY_READ_FACTS,
          container: Option.some(null),
          messages: HashMap.fromIterable([
            ["post_open", facts("post_open")],
            ["reply_ana", facts("reply_ana")],
          ]),
          decisions: HashMap.fromIterable([
            [
              "decision_1",
              facts("decision_1", {
                kind: "decision",
                provenance: { kind: "decision", ref: "decision_1", quote: null },
              }),
            ],
          ]),
        },
      });

      expect(output).toStrictEqual({
        ...read,
        evidence: "e6",
        messages: [{ ...read.messages[0], evidence: "e7" }, read.messages[1]],
        decision: { ...read.decision, evidence: "e8" },
        card: null,
      });
    }),
  );

  it.effect("returns nothing from a conversation the pass doesn't cover", () =>
    Effect.gen(function* () {
      const scope = yield* makeScope();

      const hidden = yield* applyConversationRead({
        input: {},
        output: read,
        scope,
        facts: { ...EMPTY_READ_FACTS, container: Option.some(CIRCLE_GATE) },
      });
      const unknown = yield* applyConversationRead({
        input: {},
        output: read,
        scope,
        facts: EMPTY_READ_FACTS,
      });

      expect(hidden).toStrictEqual(UNREADABLE_READ);
      expect(unknown).toStrictEqual(UNREADABLE_READ);
      expect((yield* scope.registry.evidence).size).toBe(DEFAULT_EVIDENCE.length);
    }),
  );
});

describe("applyCircleChat", () => {
  it.effect("keys chat messages and leaves calls and conversation starts as they are", () =>
    Effect.gen(function* () {
      const scope = yield* makeScope();
      const call = { kind: "call", id: "call_1", at: "2026-10-23T09:00:00.000Z", status: "ended" };

      const output = yield* applyCircleChat({
        input: {},
        scope,
        facts: {
          ...EMPTY_READ_FACTS,
          container: Option.some(null),
          messages: HashMap.fromIterable([["chat_1", facts("chat_1")]]),
        },
        output: {
          circle: circleRef("team_public"),
          entries: [
            { kind: "message", id: "chat_1", text: "Shipping **Friday**.", author: "Ana" },
            call,
          ],
        },
      });

      expect(output).toStrictEqual({
        circle: circleRef("team_public"),
        entries: [
          {
            kind: "message",
            id: "chat_1",
            text: "Shipping **Friday**.",
            author: "Ana",
            evidence: "e6",
          },
          call,
        ],
      });
      expect((yield* scope.registry.evidence).get("e6")?.excerpt).toBe("Shipping Friday.");
    }),
  );
});

describe("applyCallText", () => {
  it.effect("marks each cited segment with its evidence key", () =>
    Effect.gen(function* () {
      const scope = yield* makeScope();

      const output = yield* applyCallText({
        input: { callId: "call_1" },
        scope,
        facts: {
          ...EMPTY_READ_FACTS,
          container: Option.some(null),
          segments: HashMap.fromIterable([[callSegmentKey("call_1", 4), segmentDraft(4)]]),
        },
        output: { text: "Ana (1:02) [s4]: We ship Friday.\nBo (1:10) [s5]: Agreed." },
      });

      expect(output).toStrictEqual({
        text: "Ana (1:02) [s4 e6]: We ship Friday.\nBo (1:10) [s5]: Agreed.",
      });
    }),
  );

  it.effect("returns nothing from a call the pass doesn't cover", () =>
    Effect.gen(function* () {
      const scope = yield* makeScope();
      const hidden = { ...EMPTY_READ_FACTS, container: Option.some(PAIR_GATE) };

      expect(
        yield* applyCallText({ input: {}, scope, facts: hidden, output: { text: "[s1] Hi." } }),
      ).toStrictEqual(UNREADABLE_READ);
      expect(
        yield* applyContainerOnly({ input: {}, scope, facts: hidden, output: { text: "Hi." } }),
      ).toStrictEqual(UNREADABLE_READ);
      expect(
        yield* applyContainerOnly({
          input: {},
          scope,
          facts: { ...EMPTY_READ_FACTS, container: Option.some(null) },
          output: { text: "Hi." },
        }),
      ).toStrictEqual({ text: "Hi." });
    }),
  );
});

describe("applyMemories", () => {
  it.effect("keeps memories the pass covers and keys the ones with a covered source", () =>
    Effect.gen(function* () {
      const scope = yield* makeScope();
      const memory = (scopeGate: StoryGate | null, source: Option.Option<StoryReadFacts>) =>
        ({ scopeGate, source }) satisfies StoryMemoryFacts;

      const output = yield* applyMemories({
        input: { query: "launch" },
        scope,
        facts: {
          ...EMPTY_READ_FACTS,
          memories: HashMap.fromIterable([
            ["memory_cited", memory(null, Option.some(facts("reply_source")))],
            ["memory_plain", memory(null, Option.none())],
            ["memory_private", memory(CIRCLE_GATE, Option.some(facts("reply_other")))],
          ]),
        },
        output: {
          facts: [
            {
              memoryId: "memory_cited",
              text: "Ana owns the launch.",
              kind: "fact",
              learnedIn: "Launch plan",
              url: "https://app.reintersect.com/c/launch",
            },
            {
              memoryId: "memory_plain",
              text: "The team ships on Fridays.",
              kind: "fact",
              learnedIn: "A private planning thread",
            },
            { memoryId: "memory_private", text: "The private plan.", kind: "fact" },
          ],
          relations: [
            {
              memoryId: "memory_cited",
              subject: "Ana",
              relation: "owns",
              object: "launch",
              scope: "workspace",
            },
            {
              memoryId: "memory_private",
              subject: "Kai",
              relation: "owns",
              object: "plan",
              scope: "circle",
            },
          ],
        },
      });

      expect(output).toStrictEqual({
        facts: [
          { memoryId: "memory_cited", text: "Ana owns the launch.", kind: "fact", evidence: "e6" },
          { memoryId: "memory_plain", text: "The team ships on Fridays.", kind: "fact" },
        ],
        relations: [
          {
            memoryId: "memory_cited",
            subject: "Ana",
            relation: "owns",
            object: "launch",
            scope: "workspace",
            evidence: "e6",
          },
        ],
      });
      expect(JSON.stringify(output)).not.toContain("private plan");
      expect(JSON.stringify(output)).not.toContain("planning thread");
    }),
  );
});

describe("checkedReadTool", () => {
  const original = (output: unknown) =>
    tool({
      description: "Read something.",
      inputSchema: Schema.Struct({
        query: Schema.String.annotations({ description: "The query." }),
      }),
      runtime: Runtime.defaultRuntime,
      execute: () => Effect.succeed(output),
    });

  it.effect("shows the model the checked output, never the raw one", () =>
    Effect.gen(function* () {
      const checked = checkedReadTool({
        original: original({ secret: "raw", shown: "kept" }),
        prepare: (input) => input,
        check: ({ output }) =>
          Effect.succeed({
            shown: Schema.decodeUnknownSync(Schema.Struct({ shown: Schema.String }))(output).shown,
          }),
        runPromise: Runtime.runPromise(Runtime.defaultRuntime),
      });

      const result = yield* Effect.promise(() =>
        Promise.resolve(checked.execute?.({ query: "launch" }, EXECUTE_OPTIONS)),
      );

      expect(result).toStrictEqual({ shown: "kept" });
    }),
  );

  it.effect("fails the read when the check fails", () =>
    Effect.gen(function* () {
      const checked = checkedReadTool({
        original: original({ secret: "raw" }),
        prepare: (input) => input,
        check: () => Effect.fail("unchecked"),
        runPromise: Runtime.runPromise(Runtime.defaultRuntime),
      });

      const failure = yield* Effect.tryPromise({
        try: () => Promise.resolve(checked.execute?.({ query: "launch" }, EXECUTE_OPTIONS)),
        catch: (error) => String(error),
      }).pipe(Effect.flip);

      expect(failure).toContain("ToolExecutionFailedError");
      expect(failure).not.toContain("raw");
    }),
  );
});

const storyFacts = (overrides: Partial<StoryReadStoryFacts> = {}): StoryReadStoryFacts => ({
  gate: null,
  writing: false,
  postIds: [],
  decisionIds: [],
  ...overrides,
});

const STORY_FACTS = {
  ...EMPTY_READ_FACTS,
  stories: HashMap.fromIterable([
    ["story_open", storyFacts({ postIds: ["post_a", "post_b"], decisionIds: ["decision_a"] })],
    ["story_private", storyFacts({ gate: CIRCLE_GATE, postIds: ["post_secret"] })],
    ["story_self", storyFacts({ writing: true, postIds: ["post_self"] })],
  ]),
};

const listedStory = (storyId: string) => ({
  storyId,
  emoji: null,
  title: `Story ${storyId}`,
  phase: "doing",
  whereStands: `Where ${storyId} stands.`,
  url: `https://app.test/stories/${storyId}`,
});

const readStory = (storyId: string) => ({
  storyId,
  url: `https://app.test/stories/${storyId}`,
  markdown: `# Story ${storyId}`,
});

describe("applyStoryList", () => {
  it.effect("keeps sibling stories the pass covers and drops the story being written", () =>
    Effect.gen(function* () {
      const scope = yield* makeScope();

      const output = yield* applyStoryList({
        input: {},
        scope,
        facts: STORY_FACTS,
        output: {
          stories: Array.map(
            ["story_open", "story_private", "story_self", "story_gone"],
            listedStory,
          ),
          hasMore: false,
        },
      });

      expect(output).toStrictEqual({ stories: [listedStory("story_open")], hasMore: false });
      expect(JSON.stringify(output)).not.toContain("story_private");
      expect((yield* scope.registry.evidence).size).toBe(DEFAULT_EVIDENCE.length);
    }),
  );

  it.effect("returns nothing from an output it can't read", () =>
    Effect.gen(function* () {
      const scope = yield* makeScope();

      expect(
        yield* applyStoryList({ input: {}, scope, facts: STORY_FACTS, output: { rows: [] } }),
      ).toStrictEqual(UNREADABLE_READ);
    }),
  );
});

describe("applyStoryRead", () => {
  it.effect("opens a covered sibling story and refuses the rest", () =>
    Effect.gen(function* () {
      const scope = yield* makeScope();
      const read = (storyId: string) =>
        applyStoryRead({
          input: { storyId },
          scope,
          facts: STORY_FACTS,
          output: readStory(storyId),
        });

      expect(yield* read("story_open")).toStrictEqual(readStory("story_open"));
      expect(yield* read("story_private")).toStrictEqual(UNREADABLE_READ);
      expect(yield* read("story_gone")).toStrictEqual(UNREADABLE_READ);
      expect((yield* scope.registry.evidence).size).toBe(DEFAULT_EVIDENCE.length);
    }),
  );

  it.effect("never reads back the story being written", () =>
    Effect.gen(function* () {
      const scope = yield* makeScope(() => true);

      const output = yield* applyStoryRead({
        input: { storyId: "story_self" },
        scope,
        facts: STORY_FACTS,
        output: readStory("story_self"),
      });

      expect(output).toStrictEqual(OWN_STORY_READ);
      expect(JSON.stringify(output)).not.toContain("# Story story_self");
    }),
  );
});

describe("story read content", () => {
  it("names the Conversations and Decisions behind the stories a read shows", () => {
    expect(
      storyListContent({ output: { stories: [listedStory("story_open")] }, facts: STORY_FACTS }),
    ).toStrictEqual({
      ...NO_READ_CONTENT,
      postIds: ["post_a", "post_b"],
      decisionIds: ["decision_a"],
    });
    expect(storyReadContent({ output: readStory("story_open"), facts: STORY_FACTS })).toStrictEqual(
      { ...NO_READ_CONTENT, postIds: ["post_a", "post_b"], decisionIds: ["decision_a"] },
    );
    expect(storyReadContent({ output: OWN_STORY_READ, facts: STORY_FACTS })).toStrictEqual(
      NO_READ_CONTENT,
    );
    expect(storyReadContent({ output: UNREADABLE_READ, facts: STORY_FACTS })).toStrictEqual(
      NO_READ_CONTENT,
    );
  });
});

describe("STORY_READ_TOOL_NAMES", () => {
  it("names every read tool in the writer's tools section", () => {
    expect(
      Array.filter(STORY_READ_TOOL_NAMES, (name) => !STORY_WRITER_TOOLS_SECTION.includes(name)),
    ).toStrictEqual([]);
    expect(STORY_READ_TOOL_NAMES).toContain("GetStories");
    expect(STORY_READ_TOOL_NAMES).toContain("ReadStory");
    expect(STORY_READ_TOOL_NAMES).toHaveLength(12);
  });
});
