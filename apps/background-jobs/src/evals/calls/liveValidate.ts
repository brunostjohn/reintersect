import type { CallLiveEvalFixture, LiveExpectedItem, NamedCallLiveFixture } from "./liveFixture";
import { CallMinuteItemKind } from "@reintersect/agent-memory/prompts";
import { Array, Effect, Option, pipe } from "effect";
import { expectedKinds, readCallLiveFixtures } from "./liveFixture";

type LivePerson = CallLiveEvalFixture["people"][number];

const problemWhen = (failed: boolean, message: string) => (failed ? [message] : []);

const handlePrefix = ({ status, guest }: LivePerson) => {
  if (status === "absent") return "w";

  return guest ? "g" : "m";
};

const itemProblems = (fixture: CallLiveEvalFixture, item: LiveExpectedItem) => {
  const people = new Map(Array.map(fixture.people, (person) => [person.handle, person]));
  const spoken = Array.map(fixture.lines, ({ text }) => text.toLowerCase());
  const addressee = Option.flatMap(Option.fromNullable(item.addressee), (handle) =>
    Option.fromNullable(people.get(handle)),
  );

  return [
    ...problemWhen(
      Option.exists(Option.fromNullable(item.owner), (owner) => !people.has(owner)),
      "is owned by a handle missing from people",
    ),
    ...problemWhen(
      item.addressee !== undefined && Option.isNone(addressee),
      "is addressed to a handle missing from people",
    ),
    ...problemWhen(
      expectedKinds(item).includes("note") && !Option.exists(addressee, ({ guest }) => !guest),
      "is a note without a member addressee",
    ),
    ...problemWhen(
      !Array.some(item.keywords, (keyword) =>
        Array.some(spoken, (text) => text.includes(keyword.toLowerCase())),
      ),
      "has no keyword that any line says",
    ),
  ];
};

export const callLiveFixtureProblems = (fixture: CallLiveEvalFixture) => {
  const handles = Array.map(fixture.people, ({ handle }) => handle);
  const known = new Set(handles);
  const onCall = new Set(
    Array.map(
      Array.filter(fixture.people, ({ status }) => status !== "absent"),
      ({ handle }) => handle,
    ),
  );
  const agendaIds = new Set(Array.map(fixture.agenda, ({ id }) => id));
  const seqPairs = Array.zip(fixture.lines, Array.drop(fixture.lines, 1));

  return [
    ...problemWhen(Array.dedupe(handles).length !== handles.length, "people repeat a handle"),
    ...Array.flatMap(fixture.people, (person) =>
      problemWhen(
        !person.handle.startsWith(handlePrefix(person)),
        `${person.handle} has the wrong prefix for its status`,
      ),
    ),
    ...problemWhen(
      !Array.every(seqPairs, ([previous, next]) => next.seq > previous.seq),
      "line seqs are not strictly ascending",
    ),
    ...Array.flatMap(fixture.lines, ({ seq, speaker }) =>
      problemWhen(!onCall.has(speaker), `s${seq} is spoken by someone not on the call`),
    ),
    ...Array.flatMap(fixture.known, ({ owner, addressee }, index) =>
      problemWhen(
        (owner !== null && !known.has(owner)) || (addressee !== null && !known.has(addressee)),
        `known item ${index} names a handle missing from people`,
      ),
    ),
    ...Array.flatMap(fixture.expected.items, (item, index) =>
      Array.map(itemProblems(fixture, item), (problem) => `expected item ${index} ${problem}`),
    ),
    ...Array.flatMap(fixture.expected.covered, (id) =>
      problemWhen(!agendaIds.has(id), `covered ${id} is not on the agenda`),
    ),
    ...problemWhen(
      fixture.expected.noNotes &&
        Array.some(fixture.expected.items, (item) => expectedKinds(item).includes("note")),
      "a noNotes window expects a note",
    ),
  ];
};

export const callLiveCorpusSummary = (fixtures: ReadonlyArray<NamedCallLiveFixture>) => {
  const items = Array.flatMap(fixtures, ({ value }) => value.expected.items);
  const required = Array.filter(items, (item) => !item.optional);

  return {
    windows: fixtures.length,
    noNotesWindows: Array.filter(fixtures, ({ value }) => value.expected.noNotes).length,
    agendaWindows: Array.filter(fixtures, ({ value }) => value.agenda.length > 0).length,
    knownWindows: Array.filter(fixtures, ({ value }) => value.known.length > 0).length,
    requiredItemsByKind: Object.fromEntries(
      Array.map(CallMinuteItemKind.literals, (kind) => [
        kind,
        Array.filter(required, (item) => expectedKinds(item).includes(kind)).length,
      ]),
    ),
    optionalItems: items.length - required.length,
    coveredExpected: Array.reduce(
      fixtures,
      0,
      (total, { value }) => total + value.expected.covered.length,
    ),
  };
};

export const validateCallLiveCorpus = (directory: string) =>
  Effect.map(readCallLiveFixtures(directory), (fixtures) => ({
    mode: "live-validate" as const,
    directory,
    diagnostic: { modelCalls: 0 as const },
    summary: callLiveCorpusSummary(fixtures),
    problems: pipe(
      fixtures,
      Array.map(({ name, value }) => ({ fixture: name, problems: callLiveFixtureProblems(value) })),
      Array.filter(({ problems }) => problems.length > 0),
    ),
  }));
