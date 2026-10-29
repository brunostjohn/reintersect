import type { MemoryScope } from "@reintersect/agent-memory";
import type { CircleAgentLiveRun } from "#circleAgent/contextTypes";
import type { CircleAgentRunReport } from "#circleAgent/runReport/types";
import type {
  CircleAgentEvalFixture,
  CircleAgentEvalInput,
  CircleAgentEvalLiveRun,
  CircleAgentEvalRun,
  CircleAgentEvalThreadReply,
} from "#evals/circleAgent/types";
import { Array, Effect, HashMap, Option, Ref } from "effect";
import { EMPTY_AGENT_TURN_MEMORY_RECORD } from "#ai/tools/conversationContext";
import { hintNote } from "#ai/tools/surfacedNotes";
import { CircleAgentHandoff } from "#circleAgent/contextTypes";
import { EVAL_POST_ID, hintOf } from "#evals/circleAgent/origin";
import {
  EVAL_NOW,
  emojiCapFor,
  emojiLegendFor,
  reactedByPeople,
  usableCustomEmoji,
} from "#evals/circleAgent/room";
import { EVAL_CIRCLE_ID } from "#evals/circleAgent/simulatorState";
import { evalRoomStories } from "#evals/circleAgent/stories";

export const EMPTY_NOTEPAD = {
  notes: [],
  omittedNotes: 0,
  recentlyDone: [],
  routines: [],
  watches: [],
};

export const EVAL_ORG_ID = "org-eval";

export const EVAL_SOURCE_REPLY_ID = "reply-eval-source";

export const EVAL_THREAD_ROOT_ID = "reply-eval-root";

export const EVAL_AGENT_REPLY_ID = "reply-eval-agent";

export const EVAL_RUN_STARTER_ID = "member-eval-run-starter";

const EVAL_CONVERSATION_TITLE = "Eval conversation";

const THREAD_STARTED_AT = Date.parse("2026-09-21T09:00:00.000Z");

const REPLY_SPACING_MS = 4 * 60 * 1000;

interface ThreadReplyHeaderOptions {
  readonly reply: CircleAgentEvalThreadReply;
  readonly index: number;
}

const threadReplyAt = (index: number) => new Date(THREAD_STARTED_AT + index * REPLY_SPACING_MS);

const threadReplyHeader = ({ reply, index }: ThreadReplyHeaderOptions) => {
  const id = reply.isSource ? EVAL_SOURCE_REPLY_ID : `reply-eval-${index + 1}`;

  return `### ${reply.author} (${reply.kind}) at ${threadReplyAt(index).toISOString()} (${id})`;
};

const anchorNotes = (input: CircleAgentEvalInput) =>
  Option.match(Option.flatMap(Option.fromNullable(input.origin), hintOf), {
    onNone: () => [],
    onSome: ({ answer }) => [
      hintNote({ answer, citations: [], decisions: HashMap.empty<string, string>() }),
    ],
  });

export const EVAL_RUN_ID = "run-eval";

const EVAL_RUN_LINK = "https://app.reintersect.com/agents/run-eval";

const evalRunChange = ({ kind, title, url, state }: CircleAgentEvalRun["changes"][number]) => ({
  kind,
  title,
  url,
  state: Option.fromNullable(state),
});

const evalRunReport = (
  input: CircleAgentEvalInput,
  run: CircleAgentEvalRun,
): CircleAgentRunReport => ({
  runId: EVAL_RUN_ID,
  link: EVAL_RUN_LINK,
  task: run.task,
  brief: Option.fromNullable(run.brief),
  outcome: run.outcome,
  outcomeSentence: Option.fromNullable(run.sentence),
  finalMessage: Option.fromNullable(run.finalMessage),
  changes: Array.map(run.changes, evalRunChange),
  referenced: Array.map(run.referenced, evalRunChange),
  waitingOn: run.waitingOn,
  starter: { memberId: EVAL_RUN_STARTER_ID, name: input.member ?? "" },
});

const evalLiveRun = ({ task, owner }: CircleAgentEvalLiveRun): CircleAgentLiveRun => ({
  runId: EVAL_RUN_ID,
  ownerMemberId: EVAL_RUN_STARTER_ID,
  ownerName: owner,
  task,
  link: EVAL_RUN_LINK,
});

export const evalPromptRoom = Effect.fn("evals.circleAgent.promptRoom")(function* ({
  input,
}: CircleAgentEvalFixture) {
  const toolConversation = {
    todoSemaphore: yield* Effect.makeSemaphore(1),
    memory: {
      allowedScopes: yield* Ref.make<ReadonlyArray<MemoryScope>>([]),
      privateConversation: false,
      participantMemberIds: [],
      assistantMessageId: yield* Ref.make(EVAL_AGENT_REPLY_ID),
      attributionMemberId: yield* Ref.make<string | undefined>(undefined),
      record: yield* Ref.make(EMPTY_AGENT_TURN_MEMORY_RECORD),
      sensitiveValues: [],
      codingEnabled: false,
      connectedCircle: false,
      repositories: [],
    },
  };

  return {
    toolConversation,
    notepad: EMPTY_NOTEPAD,
    conversation: {
      postId: EVAL_POST_ID,
      title: EVAL_CONVERSATION_TITLE,
      circle: {
        id: EVAL_CIRCLE_ID,
        name: input.circle,
        slug: EVAL_CIRCLE_ID,
        visibility: "public" as const,
        external: false,
      },
    },
    brief: input.brief,
    thread: Option.map(Option.fromNullable(input.thread), ({ omittedCount, replies }) => ({
      omittedCount,
      replies: Array.map(replies, (reply, index) => ({
        authorName: reply.author,
        authorKind: reply.kind,
        header: threadReplyHeader({ reply, index }),
        text: reply.text,
        truncated: false,
        createdAt: threadReplyAt(index),
        isSource: reply.isSource,
        surfaced: reply.isSource ? anchorNotes(input) : [],
        reactions: Array.map(reply.reactions, ({ emoji, names }) => ({
          emoji,
          count: names.length,
          names,
          fromPeople: reactedByPeople(names),
        })),
      })),
    })),
    memories: Array.map(input.memories, ({ text, date }) => ({
      text,
      date: new Date(`${date}T00:00:00.000Z`),
    })),
    stories: evalRoomStories(input),
    emoji: {
      cap: emojiCapFor(input),
      usable: usableCustomEmoji(input),
      legend: emojiLegendFor(input),
    },
    handoff: CircleAgentHandoff.None(),
    threadBrief: input.brief,
    checkBack: Option.none(),
    run: Option.map(Option.fromNullable(input.run), (run) => evalRunReport(input, run)),
    liveRun: Option.map(Option.fromNullable(input.liveRun), evalLiveRun),
    asOf: new Date(input.now ?? EVAL_NOW),
  };
});
