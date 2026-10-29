import type { StoryGate } from "@reintersect/effect/schema";
import type {
  StoryBriefCitable,
  StoryBriefEvidenceHandle,
  StoryBriefHandledLine,
  StoryBriefNowLine,
  StoryBriefStory,
  StoryBriefStoryMaterial,
  StoryBriefViewer,
} from "./types.ts";
import { Array, HashMap, HashSet, Option, Order, pipe, Record } from "effect";
import { STORY_PHASE_LABELS } from "#stories/write/renderEvidence";
import { audienceGates, briefRefKey, sourceVisibleTo } from "./viewers.ts";
import { distinctWording } from "./wording.ts";

const CALENDAR_WORDS = [
  "Monday Tuesday Wednesday Thursday Friday Saturday Sunday",
  "January February March April May June July August September October November December",
  "Jan Feb Mar Apr Jun Jul Aug Sep Sept Oct Nov Dec",
];

const BRIEF_VOCABULARY = [
  ...Record.values(STORY_PHASE_LABELS),
  "Waiting on",
  "Decision",
  "Decided",
  "Agreed",
  "Reintersect",
  ...CALENDAR_WORDS,
];

export interface StoryMaterialsOptions {
  readonly viewer: StoryBriefViewer;
  readonly nowOf: (story: StoryBriefStory) => ReadonlyArray<StoryBriefNowLine>;
}

export const storyMaterialsOf = ({ viewer, nowOf }: StoryMaterialsOptions) =>
  Array.mapAccum(
    viewer.stories,
    0,
    (gatedLines, story, index): readonly [number, StoryBriefStoryMaterial] => {
      const [next, now] = Array.mapAccum(
        nowOf(story),
        gatedLines,
        (count, line): readonly [number, StoryBriefHandledLine] =>
          Array.isNonEmptyReadonlyArray(line.gates)
            ? [count + 1, { line, id: Option.some(`n${count + 1}`) }]
            : [count, { line, id: Option.none() }],
      );

      return [
        next,
        {
          story,
          handle: `s${index + 1}`,
          gates: audienceGates(story),
          sources: Array.filter(
            story.sources,
            sourceVisibleTo((gate) => Array.contains(viewer.gates, gate)),
          ),
          now,
        },
      ];
    },
  )[1];

export const shownGatesOf = ({ gates, now, sources }: StoryBriefStoryMaterial) =>
  pipe(
    [
      ...gates,
      ...Array.flatMap(now, ({ line }) => line.gates),
      ...Array.getSomes(Array.map(sources, ({ gate }) => gate)),
    ],
    Array.dedupe,
    Array.sort(Order.string),
  );

export const evidenceHandlesOf = (materials: ReadonlyArray<StoryBriefStoryMaterial>) => {
  const cited = Array.flatMap(materials, ({ story, sources }) =>
    Array.map(sources, ({ ref, gate }) => ({
      storyId: story.id,
      key: briefRefKey(ref),
      ref,
      gate,
    })),
  );
  const handled = Array.map(
    Array.dedupeWith(cited, (left, right) => left.key === right.key),
    ({ key, ref }, index) => {
      const same = Array.filter(cited, (each) => each.key === key);

      return {
        key,
        handle: `e${index + 1}`,
        evidence: {
          ref,
          storyIds: HashSet.fromIterable(Array.map(same, ({ storyId }) => storyId)),
          gates: pipe(
            Array.getSomes(Array.map(same, ({ gate }) => gate)),
            Array.dedupe,
            Array.sort(Order.string),
          ),
        } satisfies StoryBriefEvidenceHandle,
      };
    },
  );

  return {
    handleOf: new Map(Array.map(handled, ({ key, handle }) => [key, handle] as const)),
    evidence: HashMap.fromIterable(
      Array.map(handled, ({ handle, evidence }) => [handle, evidence] as const),
    ),
  };
};

export const lineHandlesOf = (materials: ReadonlyArray<StoryBriefStoryMaterial>) =>
  HashMap.fromIterable(
    Array.flatMap(materials, ({ story, now }) =>
      Array.filterMap(now, ({ line, id }) =>
        Option.map(
          id,
          (handle) =>
            [
              handle,
              { storyIds: HashSet.make(story.id), gates: line.gates } satisfies StoryBriefCitable,
            ] as const,
        ),
      ),
    ),
  );

interface MaterialTextOwner {
  readonly handle: string;
  readonly gates: ReadonlyArray<StoryGate>;
}

interface MaterialText {
  readonly text: string;
  readonly own: Option.Option<MaterialTextOwner>;
}

const materialTexts = (
  { story, sources, now }: StoryBriefStoryMaterial,
  handleOf: ReadonlyMap<string, string>,
) => [
  ...Array.map(
    [
      story.title,
      ...story.waitingOn,
      ...Option.toArray(Option.map(story.whereStands, ({ text }) => text)),
      ...Array.getSomes(Array.map(story.phaseChanges, ({ why }) => why)),
    ],
    (text): MaterialText => ({ text, own: Option.none() }),
  ),
  ...Array.map(
    now,
    ({ line, id }): MaterialText => ({
      text: line.text,
      own: Option.map(id, (handle) => ({ handle, gates: line.gates })),
    }),
  ),
  ...Array.filterMap(sources, ({ ref, gate, moment }) =>
    Option.map(
      moment,
      (text): MaterialText => ({
        text,
        own: Option.map(
          Option.all({ handle: Option.fromNullable(handleOf.get(briefRefKey(ref))), gate }),
          ({ handle, gate: each }) => ({ handle, gates: [each] }),
        ),
      }),
    ),
  ),
];

export interface BriefWordingOptions {
  readonly materials: ReadonlyArray<StoryBriefStoryMaterial>;
  readonly handleOf: ReadonlyMap<string, string>;
}

export const briefWordingOf = ({ materials, handleOf }: BriefWordingOptions) => {
  const texts = Array.map(materials, (material) => ({
    material,
    texts: materialTexts(material, handleOf),
  }));

  return distinctWording({
    gated: Array.flatMap(texts, ({ material, texts: each }) => [
      ...Array.filterMap(each, ({ text, own }) =>
        Option.map(own, ({ handle, gates }) => ({ handle, gates, text })),
      ),
      ...Array.map(each, ({ text }) => ({ handle: material.handle, gates: material.gates, text })),
    ]),
    open: [
      ...BRIEF_VOCABULARY,
      ...Array.flatMap(texts, ({ material, texts: each }) =>
        Array.filterMap(each, ({ text, own }) =>
          Option.liftPredicate(
            text,
            () => Option.isNone(own) && Array.isEmptyReadonlyArray(material.gates),
          ),
        ),
      ),
    ],
  });
};
