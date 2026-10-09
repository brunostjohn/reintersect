import type {
  PassportScene,
  SceneDecisionsChapter,
  ScenePeopleChapter,
  SceneTerritoryChapter,
} from "#types.ts";
import type { DecisionsSegment, PeopleSegment, StorySegment, TerritorySegment } from "./types";
import { Array, Option } from "effect";
import { CHAPTER_MS } from "./timing";

const peopleSegment = (chapter: ScenePeopleChapter): PeopleSegment => ({
  kind: "people",
  durationMs: CHAPTER_MS.people,
  chapter,
});

const territorySegment = (scene: PassportScene, chapter: SceneTerritoryChapter) =>
  Option.map(
    Option.liftPredicate(
      Array.filterMap(chapter.ids, (id) =>
        Array.findFirst(scene.territories, (territory) => territory.id === id),
      ),
      Array.isNonEmptyReadonlyArray,
    ),
    (territories): TerritorySegment => ({
      kind: "territory",
      durationMs: CHAPTER_MS.territory,
      chapter,
      territories,
    }),
  );

const decisionsSegment = (chapter: SceneDecisionsChapter): DecisionsSegment => ({
  kind: "decisions",
  durationMs: CHAPTER_MS.decisions,
  chapter,
});

export const buildSegments = (scene: PassportScene): ReadonlyArray<StorySegment> => {
  const { people, territory, decisions } = scene.chapters;
  const chapters: ReadonlyArray<Option.Option<StorySegment>> = [
    Option.fromNullable(people).pipe(
      Option.filter((chapter) => chapter.people.length > 0),
      Option.map(peopleSegment),
    ),
    Option.flatMap(Option.fromNullable(territory), (chapter) => territorySegment(scene, chapter)),
    Option.map(Option.fromNullable(decisions), decisionsSegment),
  ];

  return [{ kind: "time_lapse", durationMs: CHAPTER_MS.time_lapse }, ...Array.getSomes(chapters)];
};
