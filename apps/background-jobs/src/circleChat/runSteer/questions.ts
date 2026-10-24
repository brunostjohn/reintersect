import type { RunSteerAnswers, RunSteerMessage, RunSteerTarget } from "./types";
import { noul } from "@reintersect/effect/services";
import { Array, Config, Effect } from "effect";

export const RUN_STEER_QUESTIONS_VERSION = "2026-10-23.1";

export const RUN_STEER_JEV_DEFAULT_MODEL = "jev-1.13.0";

export const RUN_STEER_ACCEPT_MIN = 0.8;

export const RUN_STEER_ASIDE_MAX = 0.3;

export const RUN_STEER_EARLIER_MESSAGES = 8;

export const RUN_STEER_TEXT_MAX_CHARS = 600;

const STATE_CONTEXT =
  "`run` is an AI agent run working on a task in a team chat conversation: its `task`, its `brief` and `started_by`, the person it works for. `conversation` is that conversation's `title` and its `earlier` messages, oldest first. `message` is a new message someone posted in the conversation while the run is working: its `author`, whether the author is the person who `started_the_run`, and its `text`.";

export const RUN_STEER_JEV_QUESTIONS = {
  steers: noul(
    {
      question:
        "Does `message` add to, change, correct or redirect the work the run is doing on its task?",
      context: STATE_CONTEXT,
    },
    {
      true: "It gives the run information its task needs, changes or narrows the goal, corrects something the run got wrong or is about to get wrong, or asks it to stop, skip or do something differently",
      false:
        "It's about something else, only reacts to the run or to a person, or repeats what the brief already says",
    },
  ),
  aside: noul(
    {
      question: "Is `message` social, or meant only for a teammate rather than for the work?",
      context: STATE_CONTEXT,
    },
    {
      true: "Greetings, thanks, jokes or chatter, or a question or reply for a person that the run's task doesn't depend on",
      false: "It's about the task itself",
    },
  ),
};

export const runSteerJevModel = Config.string("AI_CIRCLE_RUN_STEER_JEV_MODEL").pipe(
  Config.withDefault(RUN_STEER_JEV_DEFAULT_MODEL),
  Effect.orDie,
);

const clip = (text: string) =>
  text.length <= RUN_STEER_TEXT_MAX_CHARS
    ? text
    : `${text.slice(0, RUN_STEER_TEXT_MAX_CHARS - 1)}…`;

export interface RunSteerEarlierMessage {
  readonly authorName: string;
  readonly text: string;
}

export interface RunSteerStateOptions {
  readonly target: RunSteerTarget;
  readonly brief: string;
  readonly earlier: ReadonlyArray<RunSteerEarlierMessage>;
  readonly message: RunSteerMessage;
}

export const runSteerJevState = ({ target, brief, earlier, message }: RunSteerStateOptions) => ({
  run: { task: target.task, brief: clip(brief), started_by: target.ownerName },
  conversation: {
    title: target.conversationTitle,
    earlier: Array.map(Array.takeRight(earlier, RUN_STEER_EARLIER_MESSAGES), (prior) => ({
      author: prior.authorName,
      text: clip(prior.text),
    })),
  },
  message: {
    author: message.authorName,
    started_the_run: message.authorMemberId === target.ownerMemberId,
    text: clip(message.text),
  },
});

export const acceptsSteer = ({ steers, aside }: RunSteerAnswers) =>
  steers >= RUN_STEER_ACCEPT_MIN && aside <= RUN_STEER_ASIDE_MAX;
