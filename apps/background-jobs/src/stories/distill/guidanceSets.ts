import type { StoryGate } from "@reintersect/effect/schema";
import type { StoryGuidanceDistill } from "./schema.ts";
import type { DistillLine, DistillSteer, GuidanceGate } from "./types.ts";
import { STORY_UNGATED_KEY } from "@reintersect/effect/schema";
import { Array, HashMap, Option, pipe, Record } from "effect";

export interface GroupGuidanceGatesOptions {
  readonly gates: ReadonlyArray<GuidanceGate>;
  readonly readerKeys: HashMap.HashMap<StoryGate, string>;
}

const setKey = (gate: StoryGate | null, readerKeys: HashMap.HashMap<StoryGate, string>) =>
  gate === null
    ? STORY_UNGATED_KEY
    : Option.match(HashMap.get(readerKeys, gate), {
        onNone: () => `gate:${gate}`,
        onSome: (key) => `readers:${key}`,
      });

export const groupGuidanceGates = ({ gates, readerKeys }: GroupGuidanceGatesOptions) =>
  pipe(
    gates,
    Array.groupBy(({ gate }) => setKey(gate, readerKeys)),
    Record.values,
  );

export interface GuidancePlace {
  readonly key: string;
  readonly gate: StoryGate | null;
  readonly lines: ReadonlyArray<DistillLine>;
  readonly steers: ReadonlyArray<DistillSteer>;
}

export const guidancePlaces = (set: Array.NonEmptyReadonlyArray<GuidanceGate>) => {
  const [, lineKeyed] = Array.mapAccum(set, 0, (offset, { lines }) => [
    offset + lines.length,
    Array.map(lines, (line, index) => ({ ...line, key: `g${offset + index + 1}` })),
  ]);
  const [, steerKeyed] = Array.mapAccum(set, 0, (offset, { steers }) => [
    offset + steers.length,
    Array.map(steers, (steer, index) => ({ ...steer, key: `s${offset + index + 1}` })),
  ]);

  return Array.map(
    Array.zip(Array.zip(set, lineKeyed), steerKeyed),
    ([[{ gate }, lines], steers], index): GuidancePlace => ({
      key: `p${index + 1}`,
      gate,
      lines,
      steers,
    }),
  );
};

export const placeOfKeys = (places: ReadonlyArray<GuidancePlace>) =>
  HashMap.fromIterable(
    Array.flatMap(places, ({ key, lines, steers }) => [
      ...Array.map(lines, (line) => [line.key, key] as const),
      ...Array.map(steers, (steer) => [steer.key, key] as const),
    ]),
  );

export const answerForPlace = (
  answer: StoryGuidanceDistill,
  { lines, steers }: GuidancePlace,
): StoryGuidanceDistill => {
  const lineKeys = Array.map(lines, ({ key }) => key);
  const steerKeys = Array.map(steers, ({ key }) => key);
  const inPlace = (keys: ReadonlyArray<string>) =>
    Array.isNonEmptyReadonlyArray(keys) &&
    Array.every(keys, (key) => Array.contains(steerKeys, key));

  return {
    keep: Array.filter(answer.keep, (key) => Array.contains(lineKeys, key)),
    update: Array.filter(answer.update, ({ id }) => Array.contains(lineKeys, id)),
    add: Array.filter(answer.add, ({ steerIds }) => inPlace(steerIds)),
    retire: Array.filter(answer.retire, ({ id }) => Array.contains(lineKeys, id)),
    memoryFacts: Array.filter(answer.memoryFacts, ({ steerId }) => inPlace([steerId])),
  };
};
