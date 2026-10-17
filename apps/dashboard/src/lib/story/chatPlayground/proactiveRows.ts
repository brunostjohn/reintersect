// i18n-ignore-file: storybook playground
import type { ChatScript, ProactiveExpectation } from "@reintersect/chat-structuring";
import type {
  CardDetailSource,
  ProactiveDecisionSource,
  ProactiveRelatedSource,
} from "$lib/components/circleChat/rowSources";
import type { FiledMessage } from "./cards";
import type { FakeStreamRow, FixturePerson } from "./chatRowFixtures";
import type { LocalEdits } from "./placement";
import { isEventKind } from "@reintersect/chat-structuring";
import { Array, Match, Option, pipe } from "effect";
import { entryIdOf, messageEntry, messageSource, postIdOf } from "./chatRowFixtures";

const REINTERSECT: FixturePerson = { id: "reintersect", name: "Reintersect", kind: "agent" };

const PRIVATE_HINT = "elsewhere";

export interface ProactiveInput {
  readonly script: ChatScript;
  readonly atMs: number;
  readonly at: (ms: number) => number;
  readonly local: LocalEdits;
  readonly cards: ReadonlyMap<string, CardDetailSource>;
  readonly filed: ReadonlyArray<FiledMessage>;
}

interface Spoken {
  readonly expectation: ProactiveExpectation;
  readonly index: number;
}

const titleOf = (script: ChatScript, conversation: string) =>
  script.conversations.find(({ key }) => key === conversation)?.title ?? conversation;

const decisionFor = (input: ProactiveInput, { expectation }: Spoken) =>
  pipe(
    Array.findLast(
      Array.filter(input.script.events, isEventKind("decision")),
      (event) => event.conversation === expectation.conversation && event.atMs <= expectation.atMs,
    ),
    Option.map(
      (event): ProactiveDecisionSource => ({
        id: event.decisionId,
        titleText: event.title,
        postId: postIdOf(event.conversation),
      }),
    ),
    Option.getOrUndefined,
  );

const relatedFor = (input: ProactiveInput, { expectation }: Spoken) =>
  pipe(
    Array.findFirst(
      input.script.expectations.proactive,
      (other) =>
        other.case === expectation.case &&
        other.atMs === expectation.atMs &&
        other.conversation !== expectation.conversation,
    ),
    Option.map((other): ProactiveRelatedSource => {
      const circleId = input.script.conversations.find(
        ({ key }) => key === other.conversation,
      )?.circleId;
      const circle = input.script.circles.find(({ id }) => id === circleId);
      const team =
        circle === undefined || expectation.why.includes(PRIVATE_HINT)
          ? undefined
          : { slug: circle.id, name: circle.name, emoji: null };

      return {
        id: postIdOf(other.conversation),
        titleText: titleOf(input.script, other.conversation),
        team,
      };
    }),
    Option.getOrUndefined,
  );

const textFor = (spoken: Spoken, title: string, related: ProactiveRelatedSource | undefined) =>
  Match.value(spoken.expectation.case).pipe(
    Match.when("reopens", () => `This might reopen the Decision on ${title}.`),
    Match.when("same_topic", () =>
      related?.team === undefined
        ? `${title} is also being discussed elsewhere.`
        : `${related.titleText} is also live in ${related.team.name}.`,
    ),
    Match.when("stuck", () => `${spoken.expectation.why}.`),
    Match.orElse(() => `This might already be answered: ${spoken.expectation.why}.`),
  );

const citationsFor = (input: ProactiveInput, { expectation }: Spoken) =>
  Option.toArray(
    Option.map(
      Array.findLast(
        input.filed,
        (message) =>
          message.conversation === expectation.conversation && message.atMs <= expectation.atMs,
      ),
      ({ commentId }) => commentId,
    ),
  );

const rowFor = (input: ProactiveInput, spoken: Spoken): FakeStreamRow => {
  const { expectation } = spoken;
  const id = `${input.script.id}.proactive-${spoken.index}`;
  const createdAt = input.at(expectation.atMs);
  const card = input.cards.get(expectation.conversation);
  const decision = expectation.case === "reopens" ? decisionFor(input, spoken) : undefined;
  const related = expectation.case === "same_topic" ? relatedFor(input, spoken) : undefined;
  const title = card?.titleText ?? titleOf(input.script, expectation.conversation);
  const state = input.local.proactive.get(id);
  const message = messageSource({
    id,
    person: REINTERSECT,
    text: textFor(spoken, decision?.titleText ?? title, related),
    createdAt,
    postId: postIdOf(expectation.conversation),
    filing: "machine",
  });

  return messageEntry(entryIdOf(createdAt, id), {
    ...message,
    proactive: {
      id,
      kind: expectation.case,
      citations: citationsFor(input, spoken),
      dismissedAt: state?.dismissedAt ?? null,
      feedback: state?.feedback ?? null,
      decision,
      relatedPostId: related?.id ?? null,
    },
  });
};

const spokenMoments = (input: ProactiveInput) => {
  const home = Array.headNonEmpty(input.script.circles).id;
  const inHome = (conversation: string) =>
    input.script.conversations.find(({ key }) => key === conversation)?.circleId === home;

  return Array.filterMap(input.script.expectations.proactive, (expectation, index) =>
    expectation.speak && expectation.atMs <= input.atMs && inHome(expectation.conversation)
      ? Option.some<Spoken>({ expectation, index })
      : Option.none(),
  );
};

export const proactiveRows = (input: ProactiveInput) =>
  Array.map(spokenMoments(input), (spoken) => rowFor(input, spoken));

export const proactiveRelatedCards = (input: ProactiveInput) =>
  Array.filterMap(spokenMoments(input), (spoken) =>
    spoken.expectation.case === "same_topic"
      ? Option.fromNullable(relatedFor(input, spoken))
      : Option.none(),
  );
