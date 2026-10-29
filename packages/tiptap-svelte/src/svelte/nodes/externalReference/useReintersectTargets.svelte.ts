import type { ReintersectReferenceDetails } from "@reintersect/effect/schema/externalReferences";
import { REINTERSECT_REFERENCE_LABELS } from "@reintersect/effect/schema/connectorResources";
import { storyReferenceTitle } from "@reintersect/tiptap/isomorphic";
import { Match, Option } from "effect";
import { useReferenceDataAdapter } from "./dataAdapter";

type ReintersectTargetIdentity = Pick<ReintersectReferenceDetails, "kind" | "identifier">;

export const useReintersectTargets = (identity: () => ReintersectTargetIdentity | undefined) => {
  const data = useReferenceDataAdapter();
  const target = $derived(identity());
  const storyId = $derived(target?.kind === "story" ? target.identifier : undefined);
  const memberId = $derived(target?.kind === "person" ? target.identifier : undefined);
  const circleSlug = $derived(target?.kind === "circle" ? target.identifier : undefined);

  const storyQuery = data?.useReintersectStory?.(() =>
    storyId === undefined ? undefined : { storyId },
  );
  const personQuery = data?.useReintersectPerson?.(() =>
    memberId === undefined ? undefined : { memberId },
  );
  const circleQuery = data?.useReintersectCircle?.(() =>
    circleSlug === undefined ? undefined : { circleSlug },
  );

  const storyRow = $derived(
    storyId !== undefined && storyQuery?.current?.id === storyId ? storyQuery.current : undefined,
  );
  const movedToId = $derived(storyRow?.mergedIntoStoryId ?? undefined);
  const movedQuery = data?.useReintersectStory?.(() =>
    movedToId === undefined ? undefined : { storyId: movedToId },
  );
  const movedTo = $derived(
    movedToId !== undefined && movedQuery?.current?.id === movedToId
      ? movedQuery.current
      : undefined,
  );
  const story = $derived(movedToId === undefined ? storyRow : movedTo);
  const person = $derived(
    memberId !== undefined && personQuery?.current?.id === memberId
      ? personQuery.current
      : undefined,
  );
  const circle = $derived(
    circleSlug !== undefined && circleQuery?.current?.slug === circleSlug
      ? circleQuery.current
      : undefined,
  );
  const storyTitle = $derived(
    story
      ? Option.getOrElse(storyReferenceTitle(story), () => REINTERSECT_REFERENCE_LABELS.story)
      : undefined,
  );
  const title = $derived(
    Match.value(target?.kind).pipe(
      Match.when("story", () => storyTitle),
      Match.when("person", () => person?.name),
      Match.when("circle", () => circle?.name),
      Match.orElse(() => undefined),
    ),
  );

  return {
    get storyQuery() {
      return movedToId === undefined ? storyQuery : movedQuery;
    },
    get personQuery() {
      return personQuery;
    },
    get circleQuery() {
      return circleQuery;
    },
    get movedHref() {
      return movedTo?.href;
    },
    get story() {
      return story;
    },
    get person() {
      return person;
    },
    get circle() {
      return circle;
    },
    get title() {
      return title;
    },
  };
};
