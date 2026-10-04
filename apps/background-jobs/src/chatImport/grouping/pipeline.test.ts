import type {
  CircleProposalDraft,
  GroupingCaps,
  GroupingChannel,
  GroupingInput,
} from "@reintersect/chat-import/grouping";
import type { ChatImportGroupingConfig } from "#chatImport/grouping/config";
import { OpenRouterClient } from "@effect/ai-openrouter";
import { describe, expect, it } from "@effect/vitest";
import { AiObservabilityDisabled, TypeSafe } from "@reintersect/effect/services";
import { Array, Effect, Layer, Option, Ref } from "effect";
import { vi } from "vitest";
import { runGroupingPipeline } from "#chatImport/grouping/pipeline";

const IMPORT_ID = "chat-import-grouping-pipeline";

const NOW = Date.UTC(2026, 9, 1);

const CONFIG: ChatImportGroupingConfig = {
  namingModel: "google/gemini-3.5-flash",
  namingProviderOrder: Option.none(),
  namingReasoningEffort: Option.none(),
  escalationModel: "google/gemini-3.5-flash-lite",
  escalationProviderOrder: Option.none(),
  escalationReasoningEffort: "minimal",
  embeddingModel: "voyageai/voyage-4-lite",
  jevModel: "jev-1.13.0",
  classifier: "llm",
  allowProviderFallbacks: true,
};

const CAPS: GroupingCaps = { maxGroups: 50, maxFolds: 50 };

interface FakeStreamCall {
  readonly prompt: string;
  readonly schemaName: string;
  readonly providerOrder?: ReadonlyArray<string>;
  readonly allowFallbacks?: boolean;
  readonly reasoningEffort?: string;
}

interface FakeEscalationCall {
  readonly placements: ReadonlyArray<unknown>;
  readonly llmProviderOrder?: ReadonlyArray<string>;
  readonly llmAllowFallbacks?: boolean;
  readonly llmReasoningEffort?: string;
}

const fake = vi.hoisted(() => ({
  communityHeader: /^#(\d+) \((\d+) channels\)[^\n]*\n([^|\n]+)/gm,
  streamCalls: [] as Array<FakeStreamCall>,
  escalationCalls: [] as Array<FakeEscalationCall>,
  escalation: "stub" as "stub" | "unreachable",
}));

vi.mock("#ai/streamObject", async (importOriginal) => {
  const actual = await importOriginal<typeof import("#ai/streamObject")>();
  const { Array: Arr, Effect: EffectRuntime } = await import("effect");

  const namedCircles = (prompt: string) =>
    Arr.map(Arr.fromIterable(prompt.matchAll(fake.communityHeader)), ([, id, , firstChannel]) => ({
      communityId: globalThis.Number(id),
      name: `Team ${firstChannel.trim().split("-")[0]}`,
      emoji: "🙂",
      description: `Work around ${firstChannel.trim()}`,
      kind: "team" as const,
      coherent: true,
    }));

  return {
    ...actual,
    streamObject: (call: FakeStreamCall) =>
      EffectRuntime.sync(() => {
        fake.streamCalls.push(call);

        return call.schemaName === "circle_naming"
          ? { value: { circles: namedCircles(call.prompt) }, usage: {}, costUsd: 0.01 }
          : { value: { merges: [], renames: [] }, usage: {}, costUsd: 0.02 };
      }),
  };
});

vi.mock("#ai", async (importOriginal) => {
  const actual = await importOriginal<typeof import("#ai")>();
  const { Effect: EffectRuntime } = await import("effect");

  return {
    ...actual,
    generateObject: () =>
      EffectRuntime.fail({ _tag: "MalformedOutput", message: "Escalation model unreachable" }),
  };
});

vi.mock("#chatImport/grouping/escalation", async (importOriginal) => {
  const actual = await importOriginal<typeof import("#chatImport/grouping/escalation")>();
  const { Effect: EffectRuntime, TestClock } = await import("effect");

  return {
    ...actual,
    runEscalation: (options: Parameters<typeof actual.runEscalation>[0]) =>
      EffectRuntime.suspend(() => {
        fake.escalationCalls.push(options);

        return fake.escalation === "unreachable"
          ? actual.runEscalation(options)
          : TestClock.adjust("2 seconds").pipe(
              EffectRuntime.as({ classifier: "llm" as const, answers: [], costUsd: 0.004 }),
            );
      }),
  };
});

const testLayer = Layer.mergeAll(
  AiObservabilityDisabled,
  Layer.succeed(OpenRouterClient.OpenRouterClient, {} as never),
  Layer.succeed(
    TypeSafe,
    TypeSafe.make({
      isConfigured: false,
      systemOne: () => Effect.die("The grouping pipeline tests stub escalation"),
    }),
  ),
);

const channel = (
  sourceChannelId: string,
  name: string,
  fields: Partial<GroupingChannel> = {},
): GroupingChannel => ({
  sourceChannelId,
  name,
  topic: "",
  purpose: "",
  memberCount: 3,
  activeDaysInWindow: 4,
  recentMessageCount: null,
  sampledMessageCount: null,
  botMessageCount: null,
  humanAuthorCount: null,
  botNames: [],
  activityCoveredSinceMs: null,
  membersUnknown: false,
  kind: "text",
  categoryName: null,
  isArchived: false,
  isPrivate: false,
  isGeneral: false,
  memberSourceIds: [],
  sourceCreatedAtMs: null,
  newestMessageAtMs: NOW,
  ...fields,
});

const teamChannels = (team: string, members: string) =>
  Array.map(["backend", "frontend", "infra", "oncall"], (area, position) =>
    channel(`C-${team}-${position}`, `${team}-${area}`, {
      topic: `${team} team work`,
      memberSourceIds: Array.map(
        [1, 2, 3],
        (offset) => `${members}${((position + offset) % 6) + 1}`,
      ),
    }),
  );

const personIds = (prefixes: ReadonlyArray<string>) =>
  Array.flatMap(prefixes, (prefix) => Array.map(Array.range(1, 6), (n) => `${prefix}${n}`));

const groupingInput = (
  channels: ReadonlyArray<GroupingChannel>,
  prefixes: ReadonlyArray<string>,
): GroupingInput => ({
  providerLabel: "Slack",
  channels,
  people: Array.map(personIds(prefixes), (sourceUserId) => ({
    sourceUserId,
    isBot: false,
    isDeleted: false,
  })),
  nowMs: NOW,
  windowDays: 30,
});

const smallWorkspace = groupingInput(
  [
    channel("C-general", "general", { isGeneral: true, memberSourceIds: ["E1", "S1"] }),
    ...teamChannels("eng", "E"),
    ...teamChannels("sales", "S"),
    channel("C-ops-0", "ops-rota", { topic: "Ops rota", memberSourceIds: ["O1", "O2"] }),
    channel("C-ops-1", "ops-handover", { topic: "Ops rota", memberSourceIds: ["O1", "O2"] }),
    channel("C-design", "design-lab", { topic: "Critiques", memberSourceIds: ["D1", "D2"] }),
    channel("C-incident", "incident-db-outage", {
      isArchived: true,
      memberSourceIds: ["E1", "E2"],
      newestMessageAtMs: NOW - 90 * 86_400_000,
    }),
  ],
  ["E", "S", "O", "D"],
);

const LARGE_TEAMS = [
  "atlas",
  "boreal",
  "cobalt",
  "delta",
  "ember",
  "fjord",
  "garnet",
  "harbor",
  "indigo",
  "juniper",
];

const largeWorkspace = groupingInput(
  [
    ...Array.flatMap(LARGE_TEAMS, (team, position) =>
      teamChannels(team, String.fromCharCode(65 + position)),
    ),
    channel("C-design", "design-lab", { topic: "Critiques", memberSourceIds: ["Z1", "Z2"] }),
  ],
  [...Array.map(LARGE_TEAMS, (_, position) => String.fromCharCode(65 + position)), "Z"],
);

interface RunOptions {
  readonly input: GroupingInput;
  readonly draft?: Option.Option<CircleProposalDraft>;
  readonly caps?: GroupingCaps;
  readonly config?: ChatImportGroupingConfig;
  readonly sharedChannelIds?: ReadonlyArray<string>;
}

const runPipeline = ({
  input,
  draft = Option.none(),
  caps = CAPS,
  config = CONFIG,
  sharedChannelIds = [],
}: RunOptions) =>
  Effect.gen(function* () {
    const saved = yield* Ref.make<ReadonlyArray<CircleProposalDraft>>([]);

    const outcome = yield* runGroupingPipeline({
      importId: IMPORT_ID,
      workspaceName: "Acme",
      request: 3,
      input,
      draft,
      saveDraft: (staged) => Ref.update(saved, Array.append(staged)),
      config,
      caps,
      embeddings: false,
      sharedChannelIds,
    });

    return { ...outcome, saved: yield* Ref.get(saved) };
  });

const reset = Effect.sync(() => {
  fake.streamCalls.length = 0;
  fake.escalationCalls.length = 0;
  fake.escalation = "stub";
});

const namingCalls = () =>
  Array.filter(fake.streamCalls, (call) => call.schemaName === "circle_naming");

const namedCommunitySizes = () =>
  Array.flatMap(namingCalls(), (call) =>
    Array.map(Array.fromIterable(call.prompt.matchAll(fake.communityHeader)), ([, , size]) =>
      globalThis.Number(size),
    ),
  );

const stagesOf = (draft: CircleProposalDraft) =>
  Array.filter(["map", "naming", "escalation"] as const, (stage) => draft[stage] !== undefined);

const channelsOf = (
  groups: ReadonlyArray<{ readonly name: string; readonly channelIds: ReadonlyArray<string> }>,
) => Object.fromEntries(Array.map(groups, (group) => [group.name, [...group.channelIds].sort()]));

describe("runGroupingPipeline", () => {
  it.effect("runs every stage once and saves the map, naming and escalation drafts in order", () =>
    Effect.gen(function* () {
      yield* reset;

      const outcome = yield* runPipeline({ input: smallWorkspace });

      expect(Array.map(outcome.saved, stagesOf)).toEqual([
        ["map"],
        ["map", "naming"],
        ["map", "naming", "escalation"],
      ]);
      expect(Array.map(outcome.saved, (draft) => [draft.version, draft.request])).toEqual([
        [1, 3],
        [1, 3],
        [1, 3],
      ]);
      expect(outcome.draft).toEqual(outcome.saved[2]);
      expect(namingCalls()).toHaveLength(1);
      expect(fake.escalationCalls).toHaveLength(1);
      expect(channelsOf(outcome.result.groups)).toMatchObject({
        General: ["C-general"],
        "Team eng": ["C-eng-0", "C-eng-1", "C-eng-2", "C-eng-3"],
        "Team sales": ["C-sales-0", "C-sales-1", "C-sales-2", "C-sales-3"],
      });
      expect(outcome.result.folds).toEqual([expect.objectContaining({ channelId: "C-incident" })]);
      expect(outcome.models).toEqual({
        naming: CONFIG.namingModel,
        escalation: null,
        embedding: null,
      });
      expect(outcome.costUsd).toBeCloseTo(0.01 + 0.02 + 0.004);
      expect(outcome.timingsMs).toEqual({ map: 0, naming: 0, escalation: 2000, assemble: 0 });
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("routes naming and escalation to their configured providers and reasoning", () =>
    Effect.gen(function* () {
      yield* reset;

      yield* runPipeline({ input: smallWorkspace });

      expect(fake.streamCalls[0]).toMatchObject({
        providerOrder: undefined,
        allowFallbacks: true,
        reasoningEffort: undefined,
      });
      expect(fake.escalationCalls[0]).toMatchObject({
        llmProviderOrder: undefined,
        llmAllowFallbacks: true,
        llmReasoningEffort: "minimal",
      });

      yield* reset;

      yield* runPipeline({
        input: smallWorkspace,
        config: {
          ...CONFIG,
          namingProviderOrder: Option.some(["cerebras"]),
          namingReasoningEffort: Option.some("low"),
          escalationProviderOrder: Option.some(["groq", "cerebras"]),
          escalationReasoningEffort: "none",
          allowProviderFallbacks: false,
        },
      });

      expect(Array.map(fake.streamCalls, (call) => call.schemaName)).toEqual([
        "circle_naming",
        "circle_review",
      ]);
      Array.forEach(fake.streamCalls, (call) =>
        expect(call).toMatchObject({
          providerOrder: ["cerebras"],
          allowFallbacks: false,
          reasoningEffort: "low",
        }),
      );
      expect(fake.escalationCalls[0]).toMatchObject({
        llmProviderOrder: ["groq", "cerebras"],
        llmAllowFallbacks: false,
        llmReasoningEffort: "none",
      });
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("places and flags escalated channels when every escalation request fails", () =>
    Effect.gen(function* () {
      yield* reset;

      fake.escalation = "unreachable";

      const outcome = yield* runPipeline({ input: largeWorkspace });
      const placed = Array.flatMap(outcome.result.groups, (group) => group.channelIds);

      expect(fake.escalationCalls).toHaveLength(1);
      expect(Array.map(outcome.saved, stagesOf)).toEqual([
        ["map"],
        ["map", "naming"],
        ["map", "naming", "escalation"],
      ]);
      expect(outcome.draft.escalation).toEqual({ classifier: "llm", answers: [], costUsd: null });
      expect(placed).toContain("C-design");
      expect(outcome.result.reviewChannelIds).toContain("C-design");
      expect(outcome.result.stats.flagged).toBe(outcome.result.reviewChannelIds.length);
      expect(outcome.models.escalation).toBeNull();
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("resumes from a saved naming draft without calling the naming model", () =>
    Effect.gen(function* () {
      yield* reset;

      const fresh = yield* runPipeline({ input: smallWorkspace });

      yield* reset;

      const resumed = yield* runPipeline({
        input: smallWorkspace,
        draft: Option.some(fresh.saved[1]),
      });

      expect(fake.streamCalls).toEqual([]);
      expect(fake.escalationCalls).toHaveLength(1);
      expect(Array.map(resumed.saved, stagesOf)).toEqual([["map", "naming", "escalation"]]);
      expect(resumed.result).toEqual(fresh.result);
      expect(resumed.costUsd).toBeCloseTo(fresh.costUsd ?? 0);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("reuses a complete draft and ignores a draft saved for another request", () =>
    Effect.gen(function* () {
      yield* reset;

      const fresh = yield* runPipeline({ input: smallWorkspace });

      yield* reset;

      const reused = yield* runPipeline({ input: smallWorkspace, draft: Option.some(fresh.draft) });

      expect(fake.streamCalls).toEqual([]);
      expect(fake.escalationCalls).toEqual([]);
      expect(reused.saved).toEqual([]);
      expect(reused.result).toEqual(fresh.result);

      const stale = yield* runPipeline({
        input: smallWorkspace,
        draft: Option.some({ ...fresh.draft, request: 2 }),
      });

      expect(namingCalls()).toHaveLength(1);
      expect(Array.map(stale.saved, stagesOf)).toHaveLength(3);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("names pairs and singletons in a small workspace", () =>
    Effect.gen(function* () {
      yield* reset;

      const outcome = yield* runPipeline({ input: smallWorkspace });

      expect(Array.some(namedCommunitySizes(), (size) => size < 3)).toBe(true);
      expect(channelsOf(outcome.result.groups)).toMatchObject({
        "Team ops": ["C-ops-0", "C-ops-1"],
        "Team design": ["C-design"],
      });
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("names only core communities at scale and places the rest by best fit", () =>
    Effect.gen(function* () {
      yield* reset;

      const outcome = yield* runPipeline({ input: largeWorkspace });
      const placed = Array.flatMap(outcome.result.groups, (group) => group.channelIds);

      expect(namedCommunitySizes().length).toBeGreaterThan(0);
      expect(Array.every(namedCommunitySizes(), (size) => size >= 3)).toBe(true);
      expect(placed).toContain("C-design");
      expect(outcome.result.reviewChannelIds).toContain("C-design");
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("respects the group and fold caps", () =>
    Effect.gen(function* () {
      yield* reset;

      const outcome = yield* runPipeline({
        input: {
          ...smallWorkspace,
          channels: [
            ...smallWorkspace.channels,
            channel("C-incident-silent", "incident-cache-outage", {
              activeDaysInWindow: 0,
              memberSourceIds: ["E1", "E2"],
              newestMessageAtMs: NOW - 60 * 86_400_000,
            }),
            channel("C-incident-recent", "incident-api-outage", {
              memberSourceIds: ["E1", "E2"],
              newestMessageAtMs: NOW - 10 * 86_400_000,
            }),
          ],
        },
        caps: { maxGroups: 1, maxFolds: 0 },
      });
      const circles = Array.filter(outcome.result.groups, (group) => !group.isGeneral);
      const placed = Array.flatMap(circles, (group) => group.channelIds);

      expect(circles).toHaveLength(1);
      expect(outcome.result.folds).toEqual([]);
      expect(placed).toContain("C-incident-recent");
      expect(placed).not.toContain("C-incident");
      expect(placed).not.toContain("C-incident-silent");
      expect(outcome.result.skipped).toEqual([
        { channelId: "C-incident", reason: "archived" },
        { channelId: "C-incident-silent", reason: "inactive" },
      ]);
      expect(outcome.result.reviewChannelIds.length).toBeGreaterThan(0);
      expect(outcome.result.reviewChannelIds).not.toContain("C-incident");
      expect(outcome.result.reviewChannelIds).not.toContain("C-incident-silent");
      expect(outcome.result.stats.circles).toBe(1);
      expect(outcome.result.stats.mergedForCap).toBeGreaterThan(0);
      expect(outcome.result.stats).toMatchObject({ folded: 0, skipped: 2, inactive: 1 });
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("keeps every shared channel alone in its own circle", () =>
    Effect.gen(function* () {
      yield* reset;

      const outcome = yield* runPipeline({
        input: smallWorkspace,
        sharedChannelIds: ["C-eng-1", "C-incident"],
      });

      expect(channelsOf(outcome.result.groups)).toMatchObject({
        "Team eng": ["C-eng-0", "C-eng-2", "C-eng-3"],
        "eng-frontend": ["C-eng-1"],
      });
      expect(outcome.result.groups).toContainEqual({
        name: "eng-frontend",
        emoji: "💬",
        channelIds: ["C-eng-1"],
        reason: "Built around #eng-frontend",
        isGeneral: false,
      });
      expect(outcome.result.folds).toEqual([expect.objectContaining({ channelId: "C-incident" })]);
      expect(outcome.result.reviewChannelIds).not.toContain("C-eng-1");
      expect(outcome.result.stats.circles).toBe(
        Array.filter(outcome.result.groups, (group) => !group.isGeneral).length,
      );
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("reserves a circle for each shared channel within the group cap", () =>
    Effect.gen(function* () {
      yield* reset;

      const outcome = yield* runPipeline({
        input: smallWorkspace,
        caps: { maxGroups: 2, maxFolds: 50 },
        sharedChannelIds: ["C-design"],
      });
      const circles = Array.filter(outcome.result.groups, (group) => !group.isGeneral);

      expect(circles).toHaveLength(2);
      expect(channelsOf(circles)).toMatchObject({ "design-lab": ["C-design"] });
      expect(outcome.result.stats.circles).toBe(2);
    }).pipe(Effect.provide(testLayer)),
  );
});
