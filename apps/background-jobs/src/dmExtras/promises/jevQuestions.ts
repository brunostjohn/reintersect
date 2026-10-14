import { noul } from "@reintersect/effect/services";
import { Config, Effect } from "effect";

export const PROMISE_JEV_QUESTIONS_VERSION = "2026-10-12.1";

export const PROMISE_JEV_DEFAULT_MODEL = "jev-1.13.0";

export const PROMISE_JEV_KEY_BEFORE_MESSAGES = 3;

export const PROMISE_JEV_GATE_BEFORE_MESSAGES = 5;

export const PROMISE_JEV_STATE_MESSAGE_MAX_CHARS = 500;

export interface PromiseKeyAnswers {
  readonly commits: number;
  readonly conditional: number;
  readonly playful: number;
  readonly aside: number;
}

export interface PromiseKeyThresholds {
  readonly commitsMin: number;
  readonly conditionalMax: number;
  readonly playfulMax: number;
  readonly asideMax: number;
}

export interface PromiseGateAnswers {
  readonly commits: number;
  readonly changes: number;
  readonly done: number;
}

export interface PromiseGateThresholds {
  readonly commitsMin: number;
  readonly changesMin: number;
  readonly doneMin: number | null;
}

const KEY_CONTEXT =
  "`line` is a message from `where`, written by `line.author`. A reader took it as a promise: `promise.text`, due `promise.due` (null when no time was given), made to `promise.made_to`. `before` lists the messages just before `line`, oldest first, and `after` is the next message, or null when `line` is the last one.";

export const PROMISE_KEY_QUESTIONS = {
  commits: noul(
    {
      question:
        "In `line`, is `line.author` really committing to do what `promise.text` says, themselves?",
      context: KEY_CONTEXT,
    },
    {
      true: "The author says they will do it, takes it on, or says yes to a request for it in `before`, and means it",
      false:
        "It is a joke, an exaggeration or an idiom; a hypothetical or a wish; an offer that depends on a condition that has not happened; a remark about the call or the conversation itself; or a task that someone else will do",
    },
  ),
  conditional: noul(
    {
      question:
        "Does what `line.author` offers in `line` depend on a condition that has not happened yet, or on someone taking the offer up?",
      context: KEY_CONTEXT,
    },
    {
      true: "It only applies if something else happens first, or it is an offer that nobody asked for or accepted, and nothing in `after` shows the condition was met or the offer taken up",
      false:
        "It is unconditional, the condition is already met, the offer was asked for or accepted, or the line only says when it will happen",
    },
  ),
  playful: noul(
    {
      question:
        "Is `line` a joke, an exaggeration or a figure of speech, and not something `line.author` actually means to do?",
      context: KEY_CONTEXT,
    },
    {
      true: "It is banter, sarcasm, an idiom, an exaggerated vow or a throwaway line",
      false: "The author means it literally, as something they will do",
    },
  ),
  aside: noul(
    {
      question:
        "Is `line` only about the call or the conversation itself, and not about a task to do afterwards?",
      context: KEY_CONTEXT,
    },
    {
      true: "It is about sharing a screen, muting, audio or connection trouble, joining or leaving, repeating something, or what the author is about to say or show right now",
      false: "It is about something to do after the conversation, or outside it",
    },
  ),
};

export const PROMISE_KEY_THRESHOLDS: PromiseKeyThresholds = {
  commitsMin: 0.5,
  conditionalMax: 0.5,
  playfulMax: 0.5,
  asideMax: 0.5,
};

export const acceptsPromise = (answers: PromiseKeyAnswers, thresholds: PromiseKeyThresholds) =>
  answers.commits >= thresholds.commitsMin &&
  answers.conditional <= thresholds.conditionalMax &&
  answers.playful <= thresholds.playfulMax &&
  answers.aside <= thresholds.asideMax;

const GATE_CONTEXT =
  "`line` is a message from `where`, written by `line.author`. `before` lists the messages before it, oldest first. `open_promises` lists promises that are still open and that `line.author` either made (`whose` is `author`) or had made to them (`whose` is `other`), with what was promised, who promised it and when it is due.";

export const PROMISE_GATE_QUESTIONS = {
  commits: noul(
    {
      question:
        "In `line`, does `line.author` commit to doing something themselves, for someone in the conversation?",
      context: GATE_CONTEXT,
    },
    {
      true: "The author says they will do it, takes it on, says when the other person will have it, or says yes to a request in `before`, even with one word or an emoji",
      false:
        "It is a question or a request to someone else, a report of something already done, a joke or an idiom, a hypothetical or a wish, an offer that depends on a condition that has not happened, a remark about the call itself, or a task that someone else will do",
    },
  ),
  changes: noul(
    {
      question:
        "Does `line` change where an earlier promise stands: does `line.author` move the date of, reword or take back something they said they would do, or tell someone who promised them something that it is no longer needed?",
      context: `${GATE_CONTEXT} The earlier promise is one of \`open_promises\`, or something promised in \`before\`.`,
    },
    {
      true: "The author gives a new day or time for their own promise, changes what they will deliver, backs out of it, or lets the other person off a promise made to them, in any wording, such as saying they already have the thing or have dealt with it themselves",
      false:
        "Nothing earlier was promised, or the line only mentions, confirms, chases or asks about the promise, refuses to move it, is about only part of it, or is about something else",
    },
  ),
  done: noul(
    {
      question: "Does `line` say that something promised earlier is now done, or has arrived?",
      context: `${GATE_CONTEXT} The earlier promise is one of \`open_promises\`, or something promised in \`before\`.`,
    },
    {
      true: "The person who promised says they have done it or handed it over, or the person it was promised to says they have received it, in any wording",
      false:
        "Nothing earlier was promised, or the line says it is still coming, partly done or about to be done, or it is about something else",
    },
  ),
};

export const PROMISE_GATE_THRESHOLDS: PromiseGateThresholds = {
  commitsMin: 0.5,
  changesMin: 0.5,
  doneMin: null,
};

export const gatesAsCommitment = (answers: PromiseGateAnswers, thresholds: PromiseGateThresholds) =>
  answers.commits >= thresholds.commitsMin;

export const gatesAsChange = (answers: PromiseGateAnswers, thresholds: PromiseGateThresholds) =>
  answers.changes >= thresholds.changesMin ||
  (thresholds.doneMin !== null && answers.done >= thresholds.doneMin);

export const promiseJevModel = Config.string("AI_STRUCTURING_PROMISE_JEV_MODEL").pipe(
  Config.withDefault(PROMISE_JEV_DEFAULT_MODEL),
  Effect.orDie,
);
