import type { StoryPassContext } from "#stories/write/types";
import { PrismaService } from "@reintersect/database";
import { probablyNamed } from "@reintersect/effect/calls";
import { Array, Effect, Option, pipe, String } from "effect";
import { whenAny } from "#stories/assign/rows";
import { storyRowGate } from "#stories/write/passes";

export const STORY_WAITING_PEOPLE_MAX = 20;

export interface StoryOpenWait {
  readonly personId: string;
  readonly probable: boolean;
}

export interface StoryWaitingPeople {
  readonly personIds: ReadonlyArray<string>;
  readonly probablePersonIds: ReadonlyArray<string>;
}

export const NO_WAITING_PEOPLE: StoryWaitingPeople = { personIds: [], probablePersonIds: [] };

export const waitingPeopleOf = (waits: ReadonlyArray<StoryOpenWait>) => {
  const personIds = Array.take(
    Array.dedupe(Array.map(waits, ({ personId }) => personId)),
    STORY_WAITING_PEOPLE_MAX,
  );

  return {
    personIds,
    probablePersonIds: Array.filter(personIds, (personId) =>
      Array.every(
        Array.filter(waits, (wait) => wait.personId === personId),
        ({ probable }) => probable,
      ),
    ),
  };
};

export const loadWaitingPeople = Effect.fn("stories.write.loadWaitingPeople")(function* (
  ctx: StoryPassContext,
) {
  const db = yield* PrismaService;

  if (ctx.pass._tag !== "Audience") return NO_WAITING_PEOPLE;

  const sources = yield* db.storySource.findMany({
    where: { storyId: ctx.storyId, state: "active", kind: "conversation" },
    select: { postId: true, gateKey: true },
  });
  const postIds = Array.dedupe(
    Array.filterMap(sources, ({ postId, gateKey }) =>
      Option.filter(Option.fromNullable(postId), () =>
        Option.exists(storyRowGate(gateKey), (gate) => ctx.covered(gate)),
      ),
    ),
  );
  const waits = yield* whenAny(
    postIds,
    db.conversationExternalWait.findMany({
      where: { postId: { in: postIds }, resolvedAt: null, person: { kind: "external" } },
      orderBy: [{ since: "asc" }, { id: "asc" }],
      select: { personId: true, probable: true },
    }),
  );

  yield* Effect.annotateCurrentSpan({
    "story.id": ctx.storyId,
    "stories.write.waiting_people": waits.length,
  });

  return waitingPeopleOf(waits);
});

export interface LoadWaitingPersonNamesOptions {
  readonly organizationId: string;
  readonly personIds: ReadonlyArray<string>;
}

export const loadWaitingPersonNames = Effect.fn("stories.write.loadWaitingPersonNames")(function* ({
  organizationId,
  personIds,
}: LoadWaitingPersonNamesOptions) {
  const db = yield* PrismaService;

  const ids = Array.dedupe(personIds);
  const people = yield* whenAny(
    ids,
    db.person.findMany({
      where: { id: { in: ids }, organizationId },
      select: { id: true, name: true },
    }),
  );

  return new Map(Array.map(people, ({ id, name }) => [id, name] as const));
});

export interface WaitingPersonNamesOptions {
  readonly people: StoryWaitingPeople;
  readonly names: ReadonlyMap<string, string>;
}

export const waitingPersonNames = ({ people, names }: WaitingPersonNamesOptions) =>
  Array.filterMap(people.personIds, (personId) =>
    Option.map(Option.fromNullable(names.get(personId)), (name) =>
      probablyNamed(name, Array.contains(people.probablePersonIds, personId)),
    ),
  );

export interface StoryWaitingOnOptions {
  readonly memberIds: ReadonlyArray<string>;
  readonly people: StoryWaitingPeople;
  readonly label: string | null;
  readonly memberNames: ReadonlyMap<string, string>;
  readonly personNames: ReadonlyMap<string, string>;
}

export const storyWaitingOn = ({
  memberIds,
  people,
  label,
  memberNames,
  personNames,
}: StoryWaitingOnOptions) =>
  Array.match(
    [
      ...Array.filterMap(memberIds, (memberId) => Option.fromNullable(memberNames.get(memberId))),
      ...waitingPersonNames({ people, names: personNames }),
    ],
    {
      onNonEmpty: (names) => names,
      onEmpty: () =>
        pipe(
          Option.fromNullable(label),
          Option.map(String.trim),
          Option.filter(String.isNonEmpty),
          Option.toArray,
        ),
    },
  );
