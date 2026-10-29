import type { GuidanceRulesOptions } from "./guidanceRules.ts";
import type { StoryGuidanceDistill } from "./schema.ts";
import { STORY_GUIDANCE_MAX_CHARS, STORY_GUIDANCE_MAX_LINES } from "@reintersect/zero/mutations";
import { Array, HashMap, Number, Option } from "effect";
import { quoted } from "#stories/write/validate/problem";
import { STORY_MEMORY_FACT_MAX_WORDS } from "./contract.ts";
import {
  citedSteers,
  guidanceText,
  linesByKey,
  memoryFactFits,
  retireIssue,
  steersByKey,
  textIssue,
} from "./guidanceRules.ts";
import { voiceProblems } from "./voice.ts";

const textProblems = (text: string) => [...Option.toArray(textIssue(text)), ...voiceProblems(text)];

export interface GuidanceProblemsOptions extends GuidanceRulesOptions {
  readonly placeOf?: HashMap.HashMap<string, string>;
}

const SINGLE_SHEET = "";

export const guidanceProblems =
  ({ lines, steers, placeOf = HashMap.empty() }: GuidanceProblemsOptions) =>
  (written: StoryGuidanceDistill) => {
    const byLine = linesByKey(lines);
    const bySteer = steersByKey(steers);
    const placeOfKey = (key: string) =>
      Option.getOrElse(HashMap.get(placeOf, key), () => SINGLE_SHEET);
    const steerPlaces = (keys: ReadonlyArray<string>) =>
      Array.dedupe(Array.map(citedSteers(bySteer, keys), ({ key }) => placeOfKey(key)));
    const addPlace = (steerIds: ReadonlyArray<string>) =>
      Array.match(steerPlaces(steerIds), {
        onEmpty: () => Option.none<string>(),
        onNonEmpty: ([place, ...rest]) =>
          Option.liftPredicate(place, () => Array.isEmptyReadonlyArray(rest)),
      });
    const retireKeys = Array.map(written.retire, ({ id }) => id);
    const updateKeys = Array.map(written.update, ({ id }) => id);

    const lineProblems = (key: string) =>
      Option.match(HashMap.get(byLine, key), {
        onNone: () => [`${key} isn't in <guidance>.`],
        onSome: ({ byPerson }) =>
          byPerson ? [`${key} was written by a person, so leave it as it is.`] : [],
      });
    const unknownSteers = (keys: ReadonlyArray<string>) =>
      Array.filterMap(Array.dedupe(keys), (key) =>
        Option.liftPredicate(`${key} isn't in <steers>.`, () => !HashMap.has(bySteer, key)),
      );

    const kept = Array.filter(
      lines,
      ({ key, byPerson }) => byPerson || !Array.contains(retireKeys, key),
    );
    const updatedText = (key: string, text: string) =>
      Option.getOrElse(
        Option.map(
          Array.findFirst(written.update, (update) => update.id === key),
          (update) => guidanceText(update.text),
        ),
        () => text,
      );
    const sheetProblem = (place: string) => {
      const keptHere = Array.filter(kept, ({ key }) => placeOfKey(key) === place);
      const addsHere = Array.filter(
        written.add,
        ({ steerIds }) => Option.getOrElse(addPlace(steerIds), () => SINGLE_SHEET) === place,
      );
      const count = keptHere.length + addsHere.length;
      const chars =
        Number.sumAll(Array.map(keptHere, ({ key, text }) => updatedText(key, text).length)) +
        Number.sumAll(Array.map(addsHere, ({ text }) => guidanceText(text).length));
      const sheet = place === SINGLE_SHEET ? "The sheet" : `The sheet for ${place}`;

      return Option.liftPredicate(
        `${sheet} would hold ${count} lines and ${chars} characters; the limit is ${STORY_GUIDANCE_MAX_LINES} lines and ${STORY_GUIDANCE_MAX_CHARS} characters. Merge or retire your lines, or add fewer.`,
        () =>
          (count > STORY_GUIDANCE_MAX_LINES || chars > STORY_GUIDANCE_MAX_CHARS) &&
          Array.isNonEmptyReadonlyArray(addsHere),
      );
    };
    const places = Array.dedupe([
      SINGLE_SHEET,
      ...Array.map(lines, ({ key }) => placeOfKey(key)),
      ...Array.map(steers, ({ key }) => placeOfKey(key)),
    ]);

    return [
      ...Array.flatMap(written.update, ({ id, text, steerIds }) => [
        ...lineProblems(id),
        ...textProblems(text),
        ...unknownSteers(steerIds),
        ...Option.toArray(
          Option.liftPredicate(
            `${id} is in ${placeOfKey(id)} but cites steers from another place (${Array.join(steerIds, ", ")}); cite only ${placeOfKey(id)}'s steers.`,
            () => Array.some(steerPlaces(steerIds), (place) => place !== placeOfKey(id)),
          ),
        ),
      ]),
      ...Array.flatMap(written.retire, ({ id, reason }) => [
        ...lineProblems(id),
        ...Option.toArray(
          Option.flatMap(
            Option.filter(HashMap.get(byLine, id), ({ byPerson }) => !byPerson),
            (line) => retireIssue({ line, reason, steers }),
          ),
        ),
      ]),
      ...Array.filterMap(Array.dedupe(retireKeys), (key) =>
        Option.liftPredicate(`${key} is both updated and retired; pick one.`, () =>
          Array.contains(updateKeys, key),
        ),
      ),
      ...Array.flatMap(written.add, ({ text, steerIds }) => [
        ...textProblems(text),
        ...unknownSteers(steerIds),
        ...Option.toArray(
          Option.liftPredicate(
            `${quoted(text)} cites no steer from <steers>. Cite the steers it comes from, or leave it out.`,
            () => Array.isEmptyReadonlyArray(citedSteers(bySteer, steerIds)),
          ),
        ),
        ...Option.toArray(
          Option.liftPredicate(
            `${quoted(text)} cites steers from more than one place (${Array.join(steerIds, ", ")}). A line rests on one place's steers, so cite one place's steers or leave it out.`,
            () => steerPlaces(steerIds).length > 1,
          ),
        ),
      ]),
      ...Array.flatMap(written.memoryFacts, ({ steerId, text }) => [
        ...unknownSteers([steerId]),
        ...voiceProblems(text),
        ...Option.toArray(
          Option.liftPredicate(
            `The memory fact ${quoted(text)} needs to be one sentence of at most ${STORY_MEMORY_FACT_MAX_WORDS} words.`,
            () => !memoryFactFits(text),
          ),
        ),
      ]),
      ...Array.filterMap(places, sheetProblem),
    ];
  };
