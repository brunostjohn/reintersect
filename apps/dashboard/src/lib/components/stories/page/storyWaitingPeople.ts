import type { StoryPageRow } from "@reintersect/zero";
import type { WhosThisUser } from "$lib/components/persons/types";
import type { StoryWaitingPersonView } from "./types";
import { m } from "@reintersect/copy/messages";
import { Array, Option } from "effect";
import { storyOutsidePersonIds } from "$lib/components/stories/list/storyRows";

type WaitingStory = Pick<
  StoryPageRow,
  "phase" | "waitingOnPersonIds" | "waitingOnProbablePersonIds"
>;

export interface StoryWaitingPersonSource {
  readonly id: string;
  readonly name: string;
  readonly memberId?: string | null;
  readonly member?: { readonly user?: WhosThisUser | null } | null;
}

interface StoryWaitingPeopleOptions {
  readonly story: WaitingStory;
  readonly rows: ReadonlyArray<StoryWaitingPersonSource>;
}

const rowFor = (rows: ReadonlyArray<StoryWaitingPersonSource>, personId: string) =>
  Array.findFirst(rows, ({ id }) => id === personId);

export const storyWaitingPeople = ({ story, rows }: StoryWaitingPeopleOptions) =>
  Array.filterMap(storyOutsidePersonIds(story), (personId) =>
    Option.map(
      rowFor(rows, personId),
      (row): StoryWaitingPersonView => ({
        personId,
        name: row.name,
        probable: Array.contains(story.waitingOnProbablePersonIds, personId),
        memberId: row.memberId ?? null,
        user: row.member?.user ?? null,
      }),
    ),
  );

interface StoryWaitingPeopleSettledOptions extends StoryWaitingPeopleOptions {
  readonly complete: boolean;
  readonly failed: boolean;
}

export const storyWaitingPeopleSettled = ({
  story,
  rows,
  complete,
  failed,
}: StoryWaitingPeopleSettledOptions) =>
  complete ||
  failed ||
  Array.every(storyOutsidePersonIds(story), (personId) => Option.isSome(rowFor(rows, personId)));

export const storyWaitingPersonName = ({ name, probable }: StoryWaitingPersonView) =>
  probable ? m.people_probably_name({ name }) : name;
