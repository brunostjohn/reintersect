// i18n-ignore-file: storybook playground
import type { ChatScript, FakeStructuringEvent } from "@reintersect/chat-structuring";
import type { ConversationPhase } from "@reintersect/effect/schema";
import type { CardMemberSource, StatusChangeSource } from "$lib/components/circleChat/rowSources";
import type { AgreedFixture, FixturePerson } from "./chatRowFixtures";
import type { LocalEdits } from "./placement";
import { Array, Option, Order, pipe } from "effect";
import { cardRow, citedRow, memberIdOf, memberRow } from "./chatRowFixtures";
import { scriptCorrections } from "./placement";

export interface FiledMessage {
  readonly commentId: string;
  readonly atMs: number;
  readonly createdAt: number;
  readonly person: FixturePerson;
  readonly text: string;
  readonly conversation: string;
}

export interface CardInput {
  readonly script: ChatScript;
  readonly events: ReadonlyArray<FakeStructuringEvent>;
  readonly atMs: number;
  readonly local: LocalEdits;
  readonly filed: ReadonlyArray<FiledMessage>;
  readonly people: ReadonlyMap<string, FixturePerson>;
}

type TextSource = "machine" | "person";

interface StatusMoment {
  readonly atMs: number;
  readonly phase: ConversationPhase;
  readonly waitingOn: ReadonlyArray<string>;
  readonly source: TextSource;
  readonly actorId: string | null;
}

interface ConversationInput extends CardInput {
  readonly conversation: string;
  readonly openedAtMs: number;
}

interface CardTitle {
  readonly title: string;
  readonly source: TextSource;
}

interface MemberInput {
  readonly filed: ReadonlyArray<FiledMessage>;
  readonly waiting: ReadonlySet<string>;
  readonly people: ReadonlyMap<string, FixturePerson>;
}

const TITLE_FALLBACK_LENGTH = 60;

const byTime = Order.mapInput(Order.number, ({ atMs }: { readonly atMs: number }) => atMs);

const latestOf = <A extends { readonly atMs: number }>(items: ReadonlyArray<A>) =>
  Array.last(Array.sort(items, byTime));

const eventsOf = <K extends FakeStructuringEvent["kind"]>(input: ConversationInput, kind: K) =>
  Array.filter(
    input.events,
    (event): event is Extract<FakeStructuringEvent, { readonly kind: K }> =>
      event.kind === kind &&
      "conversation" in event &&
      event.conversation === input.conversation &&
      event.atMs <= input.atMs,
  );

const correctionsOf = (input: ConversationInput) =>
  Array.filterMap(scriptCorrections(input.script, input.atMs), ({ atMs, actorId, correction }) => {
    if (correction.action === "status" && correction.conversation === input.conversation) {
      const { phase, waitingOn } = correction;

      return Option.some<StatusMoment>({ atMs, phase, waitingOn, source: "person", actorId });
    }
    if (correction.action === "confirmAgreed" && correction.conversation === input.conversation) {
      return Option.some<StatusMoment>({
        atMs,
        phase: "decided",
        waitingOn: [],
        source: "person",
        actorId,
      });
    }

    return Option.none();
  });

const statusMoments = (input: ConversationInput) => {
  const machine = Array.map(
    eventsOf(input, "status"),
    ({ atMs, phase, waitingOn }): StatusMoment => ({
      atMs,
      phase,
      waitingOn,
      source: "machine",
      actorId: null,
    }),
  );
  const local = pipe(
    Option.fromNullable(input.local.statuses.get(input.conversation)),
    Option.filter((status) => status.atMs <= input.atMs),
    Option.map(
      ({ atMs, phase }): StatusMoment => ({
        atMs,
        phase,
        waitingOn: [],
        source: "person",
        actorId: null,
      }),
    ),
    Option.toArray,
  );

  return Array.sort([...machine, ...correctionsOf(input), ...local], byTime);
};

const titleOf = (input: ConversationInput, filed: ReadonlyArray<FiledMessage>): CardTitle => {
  const localTitle = input.local.renames.get(input.conversation);
  if (localTitle !== undefined) return { title: localTitle, source: "person" };

  const renamed = Array.last(
    Array.filterMap(scriptCorrections(input.script, input.atMs), ({ correction }) =>
      correction.action === "rename" && correction.conversation === input.conversation
        ? Option.some(correction.title)
        : Option.none(),
    ),
  );
  const titled = Option.map(latestOf(eventsOf(input, "titled")), ({ title }) => title);
  const fallback = pipe(
    Array.head(filed),
    Option.map(({ text }) => text.slice(0, TITLE_FALLBACK_LENGTH)),
    Option.getOrElse(() => input.conversation),
  );

  return Option.match(renamed, {
    onSome: (title) => ({ title, source: "person" }),
    onNone: () => ({ title: Option.getOrElse(titled, () => fallback), source: "machine" }),
  });
};

const whyAt = (filed: ReadonlyArray<FiledMessage>, atMs: number) =>
  pipe(
    latestOf(Array.filter(filed, (message) => message.atMs <= atMs)),
    Option.map((message) =>
      citedRow({
        id: message.commentId,
        person: message.person,
        text: message.text,
        createdAt: message.createdAt,
      }),
    ),
    Option.getOrUndefined,
  );

const memberRows = ({ filed, waiting, people }: MemberInput) => {
  const participants = Array.dedupeWith(
    Array.map(filed, ({ person }) => person),
    (a: FixturePerson, b: FixturePerson) => a.id === b.id,
  );
  const waitingOnly = Array.filterMap(Array.fromIterable(waiting), (id) =>
    Array.some(participants, (person) => person.id === id)
      ? Option.none()
      : Option.fromNullable(people.get(id)),
  );

  return Array.map(
    [...participants, ...waitingOnly],
    (person): CardMemberSource => ({
      memberId: memberIdOf(person.id),
      participant: participants.includes(person),
      waitingOn: waiting.has(person.id),
      member: memberRow(person),
    }),
  );
};

const agreedOf = (input: ConversationInput) =>
  pipe(
    latestOf(eventsOf(input, "agreed")),
    Option.flatMap((event) =>
      Option.map(
        Array.last(event.evidenceMessageIds),
        (id): AgreedFixture => ({
          statement: event.statement,
          messageId: `${input.script.id}.${id}`,
          at: event.atMs,
        }),
      ),
    ),
    Option.getOrNull,
  );

const cardFor = (input: ConversationInput) => {
  const at = (ms: number) => Date.parse(input.script.startAt) + ms;
  const filed = Array.filter(input.filed, (message) => message.conversation === input.conversation);
  const moments = statusMoments(input);
  const current = Option.getOrNull(Array.last(moments));
  const waiting = new Set(current?.waitingOn ?? []);
  const actorOf = (actorId: string | null) =>
    pipe(
      Option.fromNullable(actorId),
      Option.flatMap((id) => Option.fromNullable(input.people.get(id))),
      Option.map(memberRow),
      Option.getOrUndefined,
    );
  const statusChanges = Array.map(
    moments,
    (moment, index): StatusChangeSource => ({
      id: `change-${input.conversation}-${index}`,
      fromPhase: index === 0 ? null : moments[index - 1].phase,
      toPhase: moment.phase,
      toStatusId: null,
      source: moment.source,
      waitingOnMemberIds: Array.map(moment.waitingOn, memberIdOf),
      createdAt: at(moment.atMs),
      toStatus: undefined,
      actorMember: actorOf(moment.actorId),
      whyMessage: whyAt(filed, moment.atMs),
    }),
  );
  const title = titleOf(input, filed);
  const agreed = agreedOf(input);
  const lastAtMs = Option.getOrElse(
    Option.map(Array.last(filed), ({ atMs }) => atMs),
    () => input.openedAtMs,
  );

  return cardRow({
    conversation: input.conversation,
    title: title.title,
    titleSource: title.source,
    phase: current?.phase ?? "discussing",
    phaseSource: current?.source ?? "machine",
    phaseChangedAt: at(current?.atMs ?? input.openedAtMs),
    createdAt: at(input.openedAtMs),
    lastMessageAt: at(lastAtMs),
    whereStands: Option.getOrNull(
      Option.map(latestOf(eventsOf(input, "line")), ({ line }) => line),
    ),
    starter: Option.getOrElse(
      Option.map(Array.head(filed), ({ person }) => person),
      () => Array.headNonEmpty(input.script.people),
    ),
    members: memberRows({ filed, waiting, people: input.people }),
    statusChanges: Array.reverse(statusChanges),
    commentCount: filed.length,
    agreed: agreed === null ? null : { ...agreed, at: at(agreed.at) },
    decided: current?.phase === "decided",
  });
};

export const cardsAt = (input: CardInput) => {
  const opened = Array.filterMap(input.events, (event) =>
    event.kind === "opened" && event.atMs <= input.atMs
      ? Option.some([event.conversation, event.atMs] as const)
      : Option.none(),
  );
  const firstFiled = Array.map(
    input.filed,
    ({ conversation, atMs }) => [conversation, atMs] as const,
  );
  const openedAt = new Map([...Array.reverse(firstFiled), ...opened]);

  return new Map(
    Array.filterMap(Array.fromIterable(openedAt), ([conversation, openedAtMs]) =>
      input.local.merges.has(conversation)
        ? Option.none()
        : Option.some([conversation, cardFor({ ...input, conversation, openedAtMs })] as const),
    ),
  );
};
