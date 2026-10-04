import type { CircleAgentThread, CircleAgentThreadReply } from "./contextTypes";
import { Array, Match, Option, pipe } from "effect";

export const CIRCLE_AGENT_THREAD_BRIEF_MAX_CHARS = 12_000;

const ENTRY_SEPARATOR = "\n\n";

export const threadAuthorLabel = (reply: CircleAgentThreadReply) =>
  Match.value(reply.authorKind).pipe(
    Match.when("agent", () => "Reintersect (you)"),
    Match.when("app", () => `${reply.authorName} (app)`),
    Match.when("member", () => reply.authorName),
    Match.when("imported", () => reply.authorName),
    Match.when("external", () => reply.authorName),
    Match.exhaustive,
  );

const briefEntry = (reply: CircleAgentThreadReply) =>
  `${threadAuthorLabel(reply)} at ${reply.createdAt.toISOString()}:\n${reply.text}`;

const omittedLine = (count: number) => `[${count} earlier replies not shown]`;

const newestWithin = (entries: ReadonlyArray<string>) =>
  pipe(
    Array.reverse(entries),
    Array.scan(0, (total, entry) => total + entry.length + ENTRY_SEPARATOR.length),
    Array.drop(1),
    Array.takeWhile((total) => total <= CIRCLE_AGENT_THREAD_BRIEF_MAX_CHARS),
    (fitting) => Array.takeRight(entries, fitting.length),
  );

const threadBriefText = (thread: CircleAgentThread) => {
  const entries = Array.map(thread.replies, briefEntry);
  const kept = newestWithin(entries);
  const omitted = thread.omittedCount + entries.length - kept.length;

  return pipe(omitted > 0 ? [omittedLine(omitted), ...kept] : kept, Array.join(ENTRY_SEPARATOR));
};

interface CircleAgentThreadBriefOptions {
  readonly thread: Option.Option<CircleAgentThread>;
  readonly brief: string;
}

export const circleAgentThreadBrief = ({ thread, brief }: CircleAgentThreadBriefOptions) =>
  Option.match(thread, {
    onNone: () => brief.slice(0, CIRCLE_AGENT_THREAD_BRIEF_MAX_CHARS),
    onSome: threadBriefText,
  });
