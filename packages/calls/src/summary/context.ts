import type {
  CallSummaryChatMessage,
  CallSummaryInput,
  CallSummaryLiveItem,
  CallSummaryParticipant,
} from "./types";
import { Array, DateTime, Option, Order, pipe } from "effect";
import { formatCallTimestamp, renderTranscriptLine } from "#transcript/group";
import { CHAT_TOKEN_BUDGET, estimateLineTokens } from "./tokens";

const SECTION_TAG = /<\/?\s*(participants|call|chat|transcript|items|heard_live|struck_live)\s*>/gi;

const WHITESPACE_RUN = /\s+/g;

const CHAT_OMITTED_MARKER = "[earlier messages omitted]";

const WEEKDAYS = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
] as const;

interface NewestWithinBudgetOptions {
  readonly lines: readonly string[];
  readonly budget: number;
  readonly marker: string;
}

export const neutraliseSectionTags = (text: string) => text.replace(SECTION_TAG, "");

export const renderNewestWithinBudget = ({ lines, budget, marker }: NewestWithinBudgetOptions) => {
  const available = budget - estimateLineTokens(marker);

  const kept = pipe(
    Array.reverse(lines),
    Array.map(estimateLineTokens),
    Array.scan(0, (total, tokens) => total + tokens),
    Array.drop(1),
    Array.takeWhile((total) => total <= available),
    Array.length,
  );

  const selected = Array.takeRight(lines, kept);

  return Array.join(kept < lines.length ? [marker, ...selected] : selected, "\n");
};

const describeDate = (date: string) =>
  pipe(
    DateTime.make(`${date}T00:00:00Z`),
    Option.flatMap((day) => Array.get(WEEKDAYS, DateTime.getPartUtc(day, "weekDay"))),
    Option.match({ onNone: () => date, onSome: (weekday) => `${date} (${weekday})` }),
  );

const renderCall = (input: CallSummaryInput) =>
  neutraliseSectionTags(
    Array.join(
      Array.getSomes([
        Option.some(`Workspace: ${input.workspaceName}`),
        Option.map(Option.fromNullable(input.callTitle), (title) => `Call: ${title}`),
        Option.map(Option.fromNullable(input.callDate), (date) => `Date: ${describeDate(date)}`),
        Option.some(`Length: ${formatCallTimestamp(input.durationSeconds * 1000)}`),
      ]),
      "\n",
    ),
  );

const renderChat = (input: CallSummaryInput) =>
  renderNewestWithinBudget({
    lines: pipe(
      input.chat,
      Array.sort(Order.mapInput(Order.number, (message: CallSummaryChatMessage) => message.atMs)),
      Array.map((message) =>
        neutraliseSectionTags(
          `[${formatCallTimestamp(message.atMs)}] ${message.name}: ${message.text.trim()}`,
        ),
      ),
    ),
    budget: CHAT_TOKEN_BUDGET,
    marker: CHAT_OMITTED_MARKER,
  }) || "(no chat messages)";

const describeParticipant = (participant: CallSummaryParticipant) => {
  const notes = Array.getSomes([
    Option.some(participant.kind),
    Option.liftPredicate("started the call", () => participant.startedTheCall),
    Option.map(Option.fromNullable(participant.emailDomain), (domain) => `email domain ${domain}`),
  ]);

  return `${participant.handle}: ${participant.name} (${Array.join(notes, ", ")})`;
};

const renderParticipants = (input: CallSummaryInput) =>
  neutraliseSectionTags(
    Array.join(
      [
        `Workspace email domain: ${input.workspaceEmailDomain ?? "unknown"}`,
        ...Array.map(input.participants, describeParticipant),
      ],
      "\n",
    ),
  );

export const renderCallSummaryContext = (input: CallSummaryInput) => ({
  call: renderCall(input),
  participants: renderParticipants(input),
  chat: renderChat(input),
});

const renderLiveItem = (item: CallSummaryLiveItem) => {
  const label = pipe(
    Option.fromNullable(item.addresseeName),
    Option.filter(() => item.kind === "note"),
    Option.match({
      onNone: () =>
        `${item.kind} owner=${item.ownerHandle ?? "none"}${item.ownerSetOnCall ? " (set by a person on the call)" : ""}`,
      onSome: (name) => `note for ${name}`,
    }),
  );

  return `- [s${item.seq}] ${label}: ${item.text.replace(WHITESPACE_RUN, " ").trim()}`;
};

export const renderHeardLive = (items: readonly CallSummaryLiveItem[]) =>
  pipe(
    items,
    Array.sort(Order.mapInput(Order.number, (item: CallSummaryLiveItem) => item.seq)),
    Array.map((item) => neutraliseSectionTags(renderLiveItem(item))),
    Array.join("\n"),
  );

export const renderTranscriptTurns = (input: CallSummaryInput) =>
  pipe(
    input.segments,
    Array.match({
      onEmpty: () => [],
      onNonEmpty: Array.groupWith((left, right) => left.participantId === right.participantId),
    }),
    Array.map(
      Array.map((segment) =>
        renderTranscriptLine({
          name: input.participantNames.get(segment.participantId) ?? "Unknown speaker",
          startMs: segment.startMs,
          seq: segment.seq,
          text: neutraliseSectionTags(segment.text),
        }),
      ),
    ),
  );
