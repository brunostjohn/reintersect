import { describe, expect, it } from "@effect/vitest";
import { StoryAudience } from "@reintersect/effect/schema";
import { Array, HashMap, Option } from "effect";
import {
  corpusDetectionRoom,
  corpusEdgeSignals,
  corpusRoomKeys,
  corpusUnitMeta,
} from "#evals/stories/corpus/detection";
import { generateStoriesCorpus } from "#evals/stories/corpus/generator";
import { corpusSourceLabels, corpusThemeJudgeClusters } from "#evals/stories/corpus/judgeInput";
import { corpusStoryUnits } from "#evals/stories/corpus/units";
import { candidateClusters } from "#stories/themes/communities";
import { themeJudgePrompt } from "#stories/themes/judgePrompt";
import { STORY_UNIT_TEXT_MAX_CHARS } from "#stories/units/text";
import { STORY_UNIT_WORKSPACE_ROOM, StoryUnitEligibility } from "#stories/units/types";

const corpus = generateStoriesCorpus({ seed: 2 });

const units = corpusStoryUnits(corpus);

const unitOf = (sourceKey: string) =>
  Option.getOrThrow(Array.findFirst(units, ({ draft }) => draft.sourceKey === sourceKey));

const chatsWhere = (predicate: (shares: ReadonlyArray<string>) => boolean) =>
  Array.filter(corpus.agentChats, ({ sharedCircleIds }) => predicate(sharedCircleIds));

describe("corpusStoryUnits", () => {
  it("builds one pipeline unit per corpus source", () => {
    const sources =
      corpus.conversations.length +
      corpus.calls.length +
      corpus.dmSessions.length +
      corpus.agentChats.length +
      corpus.codingSessions.length;

    expect(units).toHaveLength(sources);
    expect(
      Array.every(
        units,
        ({ text }) =>
          text.length > 0 && Array.fromIterable(text).length <= STORY_UNIT_TEXT_MAX_CHARS,
      ),
    ).toBe(true);
  });

  it("gates agent chats with the production share rules", () => {
    const unshared = chatsWhere((shares) => shares.length === 0);
    const sharedToPublic = chatsWhere((shares) => Array.contains(shares, "c-eng"));
    const sharedToPrivate = chatsWhere(
      (shares) => shares.length === 1 && Array.contains(shares, "c-hiring"),
    );

    expect(
      Array.every(unshared, ({ id }) => unitOf(`agent:${id}`).draft.gateKey === `agentChat:${id}`),
    ).toBe(true);
    expect(
      Array.every(sharedToPublic, ({ id }) => unitOf(`agent:${id}`).draft.gateKey === "story"),
    ).toBe(true);
    expect(
      Array.every(
        sharedToPrivate,
        ({ id }) => unitOf(`agent:${id}`).draft.gateKey === "circle:c-hiring",
      ),
    ).toBe(true);
    expect(unshared.length * sharedToPublic.length * sharedToPrivate.length).toBeGreaterThan(0);
  });

  it("gates DM windows by pair and coding sessions by member", () => {
    expect(
      Array.every(corpus.dmSessions, ({ id, pair }) =>
        unitOf(`dm:${pair.memberAId}:${pair.memberBId}:${id}`).draft.gateKey.startsWith("pair:"),
      ),
    ).toBe(true);
    expect(
      Array.every(
        corpus.codingSessions,
        ({ id, memberId }) => unitOf(`coding:${id}`).draft.gateKey === `member:${memberId}`,
      ),
    ).toBe(true);
  });

  it("marks the unsummarized call ineligible and themed tiny conversations eligible", () => {
    const unsummarized = Array.filter(corpus.calls, ({ summary }) => Option.isNone(summary));
    const tinyThemed = Array.filter(
      corpus.conversations,
      ({ messages, gold }) => messages.length <= 2 && gold.role === "theme",
    );

    expect(unsummarized.length).toBeGreaterThan(0);
    expect(
      Array.every(unsummarized, ({ id }) =>
        StoryUnitEligibility.$is("Ineligible")(unitOf(`call:${id}`).draft.eligibility),
      ),
    ).toBe(true);
    expect(tinyThemed.length).toBeGreaterThan(0);
    expect(
      Array.every(tinyThemed, ({ id }) =>
        StoryUnitEligibility.$is("Eligible")(unitOf(`conv:${id}`).draft.eligibility),
      ),
    ).toBe(true);
  });
});

describe("corpus detection inputs", () => {
  it("lists the workspace room and every private room", () => {
    const rooms = corpusRoomKeys(units);

    expect(rooms).toContain(STORY_UNIT_WORKSPACE_ROOM);
    expect(rooms).toContain("circle:c-leadership");
    expect(rooms).toContain("circle:c-acme");
  });

  it("keeps explicit links inside the room", () => {
    const signals = corpusEdgeSignals({ corpus, units, roomKey: STORY_UNIT_WORKSPACE_ROOM });
    const keys = Array.map(signals.units, ({ unitKey }) => unitKey);

    expect(signals.explicit.length).toBeGreaterThan(0);
    expect(
      Array.every(
        signals.explicit,
        ({ source, target }) => Array.contains(keys, source) && Array.contains(keys, target),
      ),
    ).toBe(true);
    expect(Array.every(signals.units, ({ embedding }) => Option.isNone(embedding))).toBe(true);
  });

  it("builds a detection room on the production graph and passes embeddings through", () => {
    const [first] = units;
    const embeddings = HashMap.make([first.draft.sourceKey, [1, 0, 0]] as const);
    const room = corpusDetectionRoom({ corpus, units, roomKey: first.draft.roomKey, embeddings });

    expect(room.graph.nodes.length).toBe(HashMap.size(room.units));
    expect(
      Option.flatMap(HashMap.get(room.units, first.draft.sourceKey), ({ unit }) => unit.embedding),
    ).toEqual(Option.some([1, 0, 0]));
  });

  it("makes every gold theme a production detection candidate in its main room", () => {
    const meta = corpusUnitMeta(corpus, units);

    for (const theme of corpus.themes) {
      const mainRoom = StoryAudience.$match(theme.audience, {
        Workspace: () => STORY_UNIT_WORKSPACE_ROOM,
        Gated: ({ gate }): string => gate,
      });
      const keys = Array.filter(theme.unitKeys, (key) =>
        Option.exists(
          Array.findFirst(corpus.units, ({ unitKey }) => unitKey === key),
          ({ roomKey }) => roomKey === mainRoom,
        ),
      );

      expect(Array.isNonEmptyReadonlyArray(keys)).toBe(true);
      expect(Array.isNonEmptyReadonlyArray(keys) && candidateClusters([keys], meta).length).toBe(1);
    }
  });

  it("feeds gold clusters to the production theme judge prompt", () => {
    const room = corpusDetectionRoom({ corpus, units, roomKey: "circle:c-leadership" });
    const theme = Option.getOrThrow(Array.findFirst(corpus.themes, ({ id }) => id === "t12"));
    const entries = corpusThemeJudgeClusters({
      room,
      clusters: [{ unitKeys: theme.unitKeys, centroid: Option.none() }],
      labels: corpusSourceLabels(corpus),
    });
    const prompt = themeJudgePrompt({
      clusters: Array.map(entries, ({ judged }) => judged),
      stories: [],
    });

    expect(entries).toHaveLength(1);
    expect(Array.headNonEmpty(Option.getOrThrow(Array.head(entries)).judged.units).title).not.toBe(
      "Untitled",
    );
    expect(prompt.user).toContain('"circle": "Leadership"');
  });
});
