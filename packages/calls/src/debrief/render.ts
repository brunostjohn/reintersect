import type { CallSummary, CallSummaryItem } from "#schema/summary";
import type { CallDebriefCandidate, CallDebriefCounterpart, CallDebriefParticipant } from "./types";
import { Array, Match, Option, pipe } from "effect";
import { CALL_SUMMARY_REINTERSECT_OWNER } from "#schema/summary";
import { callDebriefRef } from "./refs";

const DEBRIEF_SECTION_TAG =
  /<\/?\s*(call|participants|counterpart|recap|memory|conversation|transcript)\s*>/gi;

export const neutraliseDebriefTags = (text: string) => text.replace(DEBRIEF_SECTION_TAG, "");

type HandleNames = ReadonlyMap<string, string>;

export const debriefHandleNames = (participants: readonly CallDebriefParticipant[]) =>
  new Map(
    Array.map(participants, ({ handle, kind, name }) => [handle, `${name} (${kind})`] as const),
  );

const person = (names: HandleNames, handle: string | null) =>
  pipe(
    Option.fromNullable(handle),
    Option.map((value) =>
      value === CALL_SUMMARY_REINTERSECT_OWNER
        ? "Reintersect"
        : (names.get(value) ?? "someone not on the list"),
    ),
    Option.getOrElse(() => "no one named"),
  );

const citeList = (cites: readonly string[]) => `[${cites.join(", ")}]`;

const renderItem = (item: CallSummaryItem, names: HandleNames) =>
  Match.valueTags(item, {
    point: ({ text, details }) =>
      [`point: ${text}`, ...Array.map(details, (detail) => `    - ${detail}`)].join("\n"),
    agreement: ({ text }) => `agreed: ${text}`,
    question: ({ text, askedBy, answer }) =>
      `question asked by ${person(names, askedBy)}: ${text} ${Option.match(
        Option.fromNullable(answer),
        {
          onNone: () => "(unanswered)",
          onSome: (reply) => `(answered by ${person(names, reply.by)}: ${reply.text})`,
        },
      )}`,
    figure: ({ label, value, statedBy }) =>
      `figure stated by ${person(names, statedBy)}: ${label} = ${value}`,
    claim: ({ text, statedBy }) => `claim stated by ${person(names, statedBy)}: ${text}`,
    concern: ({ text, raisedBy, addressed }) =>
      `concern raised by ${person(names, raisedBy)} (${addressed ? "addressed" : "not addressed"}): ${text}`,
    idea: ({ text, by, backed }) =>
      `idea from ${person(names, by)} (${backed ? "backed" : "not backed"}): ${text}`,
    lesson: ({ text, tone }) => `lesson (${tone}): ${text}`,
    update: ({ text, owner, status }) => `update from ${person(names, owner)} (${status}): ${text}`,
    quote: ({ text, by }) => `quote from ${person(names, by)}: "${text}"`,
  });

export const renderDebriefRecap = (summary: CallSummary, names: HandleNames) => {
  const topics = Array.flatMap(summary.topics, (topic, topicIndex) => [
    `Topic t${topicIndex} (${topic.purpose}): ${topic.title}`,
    ...Array.map(
      topic.items,
      (item, itemIndex) =>
        `  ${callDebriefRef({ _tag: "item", topic: topicIndex, item: itemIndex })} ${renderItem(
          item,
          names,
        )} ${citeList(item.cites)}`,
    ),
  ]);
  const steps = Array.map(
    summary.nextSteps,
    (step, index) =>
      `${callDebriefRef({ _tag: "nextStep", index })} owner ${person(names, step.owner)}${
        step.due === null ? "" : `, due ${step.due}`
      }: ${step.text} ${citeList(step.cites)}`,
  );

  return neutraliseDebriefTags(
    [
      `Headline: ${summary.headline}`,
      `Overview: ${summary.overview.text} ${citeList(summary.overview.cites)}`,
      `Purposes: ${summary.purposes.join(", ")}`,
      "",
      ...(topics.length === 0 ? ["(no topics)"] : topics),
      "",
      "Next steps:",
      ...(steps.length === 0 ? ["(none)"] : Array.map(steps, (step) => `  ${step}`)),
    ].join("\n"),
  );
};

const candidateContext = (candidate: CallDebriefCandidate) =>
  Match.value(candidate.group).pipe(
    Match.when("fact", () =>
      Option.match(Option.fromNullable(candidate.replacedBy), {
        onNone: () => `fact about ${candidate.company ?? "them"}`,
        onSome: ({ onThisCall, text }) =>
          `earlier fact about ${candidate.company ?? "them"}, ${
            onThisCall ? "replaced on this call" : "later replaced"
          } by "${text}"`,
      }),
    ),
    Match.when("promise", () => "their open promise"),
    Match.when("commitment", () => "our open commitment"),
    Match.when("continuity", () => "circle memory"),
    Match.when("consistency", () => `what we told ${candidate.company ?? "another company"}`),
    Match.exhaustive,
  );

const dueNote = ({ dueOn, overdue }: CallDebriefCandidate) =>
  dueOn === null ? "" : `, due ${dueOn}${overdue ? ", overdue" : ""}`;

export const renderDebriefCandidates = (candidates: readonly CallDebriefCandidate[]) =>
  Array.match(candidates, {
    onEmpty: () => "(nothing)",
    onNonEmpty: (entries) =>
      neutraliseDebriefTags(
        Array.map(
          entries,
          (candidate) =>
            `${candidate.alias} (${candidateContext(candidate)}${dueNote(candidate)}; from ${
              candidate.sourceLabel
            } on ${candidate.observedOn}): ${candidate.text}`,
        ).join("\n"),
      ),
  });

export const renderDebriefCounterparts = (counterparts: readonly CallDebriefCounterpart[]) =>
  Array.match(counterparts, {
    onEmpty: () => "(an internal call with no outside company)",
    onNonEmpty: (entries) =>
      neutraliseDebriefTags(
        Array.map(entries, ({ contacts, name }) =>
          contacts.length === 0 ? name : `${name}: ${contacts.join(", ")}`,
        ).join("\n"),
      ),
  });

export const renderDebriefParticipants = (participants: readonly CallDebriefParticipant[]) =>
  neutraliseDebriefTags(
    Array.map(participants, ({ kind, name }) => `${name} (${kind})`).join("\n") ||
      "(no participants)",
  );
