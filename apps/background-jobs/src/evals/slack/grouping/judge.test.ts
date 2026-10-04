import type { GroupingChannel } from "@reintersect/chat-import/grouping";
import type { NormalizedProposalGroup } from "@reintersect/chat-import/proposal";
import type { GeneratedWorkspace, GoldChannel } from "#evals/slack/workspace/types";
import { OpenRouterClient } from "@effect/ai-openrouter";
import { describe, expect, it } from "@effect/vitest";
import { AiObservabilityDisabled } from "@reintersect/effect/services";
import { Array, Effect, Layer, Option, pipe, Record, Schema } from "effect";
import { beforeEach, vi } from "vitest";
import {
  judgeCircleNames,
  SLACK_GROUPING_JUDGE_BATCH_SIZE,
  SLACK_GROUPING_JUDGE_MODEL,
  SLACK_GROUPING_JUDGE_SAMPLE_CHANNELS,
} from "#evals/slack/grouping/judge";
import { HIDDEN_EVIDENCE } from "#evals/slack/workspace/evidence";

interface JudgeCall {
  readonly model: string;
  readonly prompt: string;
  readonly reasoningEffort: unknown;
}

interface StubVerdict {
  readonly id: string;
  readonly recognisable: number;
  readonly generic: boolean;
}

const judge = vi.hoisted(() => ({
  calls: [] as Array<JudgeCall>,
  respond: (_ids: ReadonlyArray<string>): ReadonlyArray<StubVerdict> | null => [],
}));

vi.mock("#ai", async (importOriginal) => {
  const actual = await importOriginal<typeof import("#ai")>();
  const { Effect: EffectRuntime } = await import("effect");

  return {
    ...actual,
    generateObject: (call: JudgeCall) =>
      EffectRuntime.suspend(() => {
        judge.calls.push(call);

        const ids = Array.map(
          Array.fromIterable(call.prompt.matchAll(/^\{"id":"(c\d+)"/gm)),
          (match) => match[1] ?? "",
        );
        const verdicts = judge.respond(ids);

        return verdicts === null
          ? EffectRuntime.fail({ _tag: "MalformedOutput", message: "Expected verdicts" })
          : EffectRuntime.succeed({ value: { verdicts }, usage: {}, costUsd: 0.001 });
      }),
  };
});

const testLayer = Layer.mergeAll(
  AiObservabilityDisabled,
  Layer.succeed(OpenRouterClient.OpenRouterClient, {} as never),
);

const PayloadSchema = Schema.parseJson(
  Schema.Struct({
    id: Schema.String,
    name: Schema.String,
    gold: Schema.String,
    channels: Schema.Number,
    sample: Schema.Array(Schema.String),
  }),
);

const channel = (sourceChannelId: string, topic: string): GroupingChannel => ({
  sourceChannelId,
  name: `chan-${sourceChannelId}`,
  topic,
  purpose: "",
  memberCount: 3,
  isArchived: false,
  isPrivate: false,
  isGeneral: false,
  memberSourceIds: [],
  membersUnknown: false,
  sourceCreatedAtMs: null,
  kind: "text",
  categoryName: null,
  ...HIDDEN_EVIDENCE,
  activeDaysInWindow: 1,
});

const gold = (circle: string | null): GoldChannel => ({
  kind: "team",
  circle,
  disposition: circle === null ? "skip" : "circle",
  skipReason: null,
  important: false,
  activity: {
    newestMessageAtMs: null,
    oldestInWindowAtMs: null,
    activeDaysInWindow: 0,
    recentMessageCount: 0,
  },
  authorship: { botMessageCount: 0, humanAuthorCount: 0, botNames: [] },
});

const CIRCLES = 17;

const CHANNELS_PER_CIRCLE = 10;

const goldOf = (circle: number, position: number) => {
  if (circle === 0) return position < 5 ? "team:beta" : "team:alpha";
  if (circle === 1) return null;

  return position < 6 ? `team:t${circle}` : "dept:shared";
};

const channelId = (circle: number, position: number) => `C${circle}-${position}`;

const layout = Array.flatMap(Array.range(0, CIRCLES - 1), (circle) =>
  Array.map(Array.range(0, CHANNELS_PER_CIRCLE - 1), (position) => ({
    id: channelId(circle, position),
    topic: position === 0 ? `Topic ${circle}` : "",
    gold: goldOf(circle, position),
  })),
);

const WORKSPACE: GeneratedWorkspace = {
  workspaceName: "Acme",
  input: {
    providerLabel: "Slack",
    channels: [
      channel("C-general", ""),
      ...Array.map(layout, ({ id, topic }) => channel(id, topic)),
    ],
    people: [],
    nowMs: Date.UTC(2026, 9, 1),
    windowDays: 30,
  },
  gold: Record.fromEntries(
    Array.map(layout, ({ id, gold: circle }) => [id, gold(circle)] as const),
  ),
  sweep: null,
};

const GROUPS: ReadonlyArray<NormalizedProposalGroup> = [
  { name: "General", emoji: "🏠", channelIds: ["C-general"], reason: "", isGeneral: true },
  ...Array.map(
    Array.range(0, CIRCLES - 1),
    (circle): NormalizedProposalGroup => ({
      name: `Circle ${circle}`,
      emoji: "🙂",
      channelIds: Array.map(Array.range(0, CHANNELS_PER_CIRCLE - 1), (position) =>
        channelId(circle, position),
      ),
      reason: `Work for circle ${circle}`,
      isGeneral: false,
    }),
  ),
];

const payloads = (call: JudgeCall | undefined) =>
  pipe(
    Option.fromNullable(call),
    Option.map(({ prompt }) =>
      Array.filterMap(prompt.split("\n"), (line) =>
        Option.liftPredicate(line, (text) => text.startsWith('{"id"')),
      ),
    ),
    Option.getOrElse(Array.empty),
    Array.map((line) => Schema.decodeUnknownSync(PayloadSchema)(line)),
  );

beforeEach(() => {
  judge.calls.length = 0;
});

describe("judgeCircleNames", () => {
  it.effect("scores every named circle in batches with its gold label and a channel sample", () =>
    Effect.gen(function* () {
      judge.respond = (ids) => [
        ...Array.filterMap(ids, (id) =>
          Option.liftPredicate({ id, recognisable: 4, generic: id === "c2" }, () => id !== "c3"),
        ),
        { id: "c1", recognisable: 1, generic: true },
      ];

      const report = yield* judgeCircleNames({ workspace: WORKSPACE, groups: GROUPS });
      const [first, second] = judge.calls;
      const firstPayloads = payloads(first);

      expect(judge.calls).toHaveLength(2);
      expect(first).toMatchObject({ model: SLACK_GROUPING_JUDGE_MODEL, reasoningEffort: "low" });
      expect(firstPayloads).toHaveLength(SLACK_GROUPING_JUDGE_BATCH_SIZE);
      expect(payloads(second)).toHaveLength(CIRCLES - SLACK_GROUPING_JUDGE_BATCH_SIZE);
      expect(first?.prompt).not.toContain('"name":"General"');
      expect(first?.prompt).not.toContain("\u2014");
      expect(firstPayloads[0]).toMatchObject({
        id: "c1",
        name: "Circle 0",
        gold: "team:alpha (5), team:beta (5)",
        channels: CHANNELS_PER_CIRCLE,
      });
      expect(firstPayloads[0]?.sample).toHaveLength(SLACK_GROUPING_JUDGE_SAMPLE_CHANNELS);
      expect(firstPayloads[0]?.sample[0]).toBe("chan-C0-0: Topic 0");
      expect(firstPayloads[1]?.gold).toBe("none");
      expect(firstPayloads[2]?.gold).toBe("team:t2 (6), dept:shared (4)");
      expect(report.circles).toHaveLength(CIRCLES);
      expect(report.circles[0]).toMatchObject({
        name: "Circle 0",
        emoji: "🙂",
        description: "Work for circle 0",
        gold: "team:alpha (5), team:beta (5)",
        channels: CHANNELS_PER_CIRCLE,
        verdict: { recognisable: 4, generic: false },
      });
      expect(report.circles[1]?.verdict).toEqual({ recognisable: 4, generic: true });
      expect(report.circles[2]?.verdict).toBeNull();
      expect(report.costUsd).toBeCloseTo(0.002);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("leaves a failed batch unjudged and keeps the verdicts of the others", () =>
    Effect.gen(function* () {
      judge.respond = (ids) =>
        Array.contains(ids, `c${CIRCLES}`)
          ? null
          : Array.map(ids, (id) => ({ id, recognisable: 5, generic: false }));

      const report = yield* judgeCircleNames({ workspace: WORKSPACE, groups: GROUPS });
      const verdicts = Array.map(report.circles, (circle) => circle.verdict);

      expect(judge.calls).toHaveLength(3);
      expect(Array.filter(verdicts, (verdict) => verdict === null)).toHaveLength(
        CIRCLES - SLACK_GROUPING_JUDGE_BATCH_SIZE,
      );
      expect(report.costUsd).toBeCloseTo(0.001);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("makes no call when the proposal has only General", () =>
    Effect.gen(function* () {
      const report = yield* judgeCircleNames({
        workspace: WORKSPACE,
        groups: Array.take(GROUPS, 1),
      });

      expect(judge.calls).toEqual([]);
      expect(report).toEqual({ circles: [], costUsd: 0 });
    }).pipe(Effect.provide(testLayer)),
  );
});
