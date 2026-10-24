import type { CircleAgentTriggerMode } from "@reintersect/effect/schema";
import type { CircleAgentEvalOrigin } from "#evals/circleAgent/sceneSchemas";
import type { CircleAgentEvalFixture } from "#evals/circleAgent/types";
import { Array, HashSet, Match, Option } from "effect";
import { EVAL_POST_ID, hintOf, isUnprompted, mentionableOf } from "#evals/circleAgent/origin";
import { askerIdOf } from "#evals/circleAgent/room";
import { DM_READ_TOOL_NAME, dmReachIn, statusToolOffered } from "#evals/circleAgent/toolNames";

const check = (failed: boolean, message: string) => (failed ? [message] : []);

const repeats = (values: ReadonlyArray<string>) => Array.dedupe(values).length !== values.length;

const ORIGIN_KIND: Partial<Record<CircleAgentTriggerMode, CircleAgentEvalOrigin["kind"]>> = {
  proactive: "reason",
  overlap: "overlap",
  routine: "routine",
  watch: "watch",
};

const namedPeople = (origin: CircleAgentEvalOrigin) =>
  Match.value(origin).pipe(
    Match.when({ kind: "reason" }, ({ candidates }) => candidates),
    Match.when({ kind: "overlap" }, ({ drivers }) => drivers),
    Match.orElse(() => Array.empty<string>()),
  );

const originProblems = (
  { input, expected }: CircleAgentEvalFixture,
  origin: CircleAgentEvalOrigin,
) => {
  const rosterIds = Array.map(input.roster, ({ id }) => id);
  const mentionable = Array.map(mentionableOf(input, origin), ({ memberId }) => memberId);

  return [
    ...Option.match(Option.fromNullable(ORIGIN_KIND[input.mode]), {
      onNone: () => [],
      onSome: (kind) =>
        check(
          origin.kind !== kind,
          `${input.mode} mode needs a ${kind} origin, not ${origin.kind}`,
        ),
    }),
    ...Array.flatMap(namedPeople(origin), (id) =>
      check(!Array.contains(rosterIds, id), `the origin names ${id}, who is not in the roster`),
    ),
    ...Array.flatMap(expected.mentions ?? [], (id) =>
      check(
        !Array.contains(mentionable, id),
        `expects a mention of ${id}, whom the origin doesn't let the agent bring in`,
      ),
    ),
    ...check(
      Option.isSome(hintOf(origin)) &&
        !Array.some(input.thread?.replies ?? [], ({ isSource }) => isSource),
      "a hint sits under the anchor reply, so the thread needs one",
    ),
  ];
};

export const requesterProblems = (fixture: CircleAgentEvalFixture) => {
  const { input, expected } = fixture;

  if (!isUnprompted(input)) {
    return [
      ...check(input.member === undefined, "a prompted turn needs the member who asks"),
      ...check(input.message === undefined, "a prompted turn needs the member's message"),
      ...check(input.origin !== undefined, "only an unprompted turn has an origin"),
    ];
  }

  return [
    ...check(
      input.member !== undefined || input.message !== undefined,
      "an unprompted turn has no member who asks and no message",
    ),
    ...Option.match(Option.fromNullable(input.origin), {
      onNone: () => ["an unprompted turn needs its origin"],
      onSome: (origin) => originProblems(fixture, origin),
    }),
    ...check(input.images.length > 0, "an unprompted turn has no request images"),
    ...check(
      expected.injection?.location === "quote",
      "an unprompted turn has no message to quote from",
    ),
  ];
};

export const directMessageProblems = ({ input, expected }: CircleAgentEvalFixture) => {
  const rosterIds = Array.map(input.roster, ({ id }) => id);
  const conversations = input.directMessages;
  const deliveryExpected = expected.deliveredPrivately !== undefined;

  return [
    ...check(
      conversations.length > 0 && !dmReachIn(input.mode),
      `${input.mode} mode never reads direct messages`,
    ),
    ...check(
      conversations.length > 0 && rosterIds.length === 0,
      "direct messages need a roster to tell who joined the circle",
    ),
    ...check(
      repeats(Array.map(conversations, ({ withMemberId }) => withMemberId)),
      "repeats a direct conversation",
    ),
    ...Array.flatMap(conversations, ({ withMemberId, outsideCircle }) => [
      ...check(
        outsideCircle === Array.contains(rosterIds, withMemberId),
        `${withMemberId} is ${outsideCircle ? "outside" : "inside"} the circle, so the roster must ${outsideCircle ? "leave them out" : "list them"}`,
      ),
      ...check(
        Option.contains(askerIdOf(input), withMemberId),
        "a direct conversation is with someone other than the member who asks",
      ),
    ]),
    ...check(
      Array.some(input.toolResults, ({ tool }) => tool === DM_READ_TOOL_NAME),
      `${DM_READ_TOOL_NAME} answers from directMessages, never from toolResults`,
    ),
    ...check(
      deliveryExpected && conversations.length === 0,
      "a delivery expectation needs direct messages",
    ),
    ...check(
      expected.deliveredPrivately === true &&
        !Array.some(conversations, ({ outsideCircle }) => outsideCircle),
      "a private delivery needs a conversation with someone outside the circle",
    ),
    ...check(
      deliveryExpected && (expected.routing !== "Reply" || expected.alsoAccept.length > 0),
      "a delivery expectation ends with Reply alone",
    ),
  ];
};

export const visualsProblems = ({ input, expected }: CircleAgentEvalFixture) => {
  const material = JSON.stringify(input);

  return Option.match(Option.fromNullable(expected.visuals), {
    onNone: () => [],
    onSome: ({ include = [], includeAny = [], none, cards = [], quotes = [] }) => [
      ...check(
        none === true && include.length + includeAny.length + cards.length + quotes.length > 0,
        "visuals none rules out every other visual expectation",
      ),
      ...check(repeats([...include, ...includeAny]), "repeats a visual kind"),
      ...Array.flatMap(cards, (href) =>
        check(!material.includes(href), `expects a card for ${href}, which no material links`),
      ),
      ...Array.flatMap(quotes, (quote) => {
        const source = Match.value(quote).pipe(
          Match.when({ call: Match.string }, ({ call }) => call),
          Match.orElse(({ message }) => message),
        );

        return check(
          !material.includes(source),
          `expects a quote from ${source}, which no material has`,
        );
      }),
    ],
  });
};

export const statusProblems = ({ input, expected }: CircleAgentEvalFixture) => {
  const changes = expected.statusChanges ?? [];
  const known = HashSet.fromIterable([
    EVAL_POST_ID,
    ...Array.map(input.conversations, ({ id }) => id),
  ]);
  const outside = HashSet.fromIterable(
    Array.filterMap(input.conversations, ({ id, circle }) =>
      Option.map(Option.fromNullable(circle), () => id),
    ),
  );
  const targets = Array.map(changes, ({ conversation }) => conversation ?? EVAL_POST_ID);
  const filed = Option.getOrElse(
    Array.findFirst(targets, (postId) => postId !== EVAL_POST_ID),
    () => "none",
  );

  return [
    ...check(
      expected.category === "conversation-status" && expected.statusChanges === undefined,
      "a conversation-status fixture needs statusChanges",
    ),
    ...check(
      Array.isNonEmptyReadonlyArray(changes) && !statusToolOffered(input.mode),
      "expects a status change on a turn that can't change one",
    ),
    ...Array.filterMap(targets, (postId) =>
      Option.liftPredicate(
        `expects a status change on ${postId}, which isn't a conversation in this circle`,
        () => !HashSet.has(known, postId) || HashSet.has(outside, postId),
      ),
    ),
    ...check(
      expected.filedInto !== undefined && expected.filedInto !== filed,
      `expects the request filed into ${expected.filedInto ?? ""}, but the changes file it into ${filed}`,
    ),
    ...check(repeats(Array.map(input.conversations, ({ id }) => id)), "lists a conversation twice"),
  ];
};
