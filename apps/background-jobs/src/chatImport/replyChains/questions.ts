import type { ReplyChainVerdictAnswers } from "#chatImport/replyChains/types";
import { noul, score } from "@reintersect/effect/services";
import { Config } from "effect";

export const REPLY_CHAIN_QUESTIONS_VERSION = "2026-10-04.1";

export const REPLY_CHAIN_JEV_DEFAULT_MODEL = "jev-1.13.0";

export const REPLY_CHAIN_STATE_HEAD_MESSAGES = 20;

export const REPLY_CHAIN_STATE_TAIL_MESSAGES = 10;

export const REPLY_CHAIN_STATE_MESSAGE_MAX_CHARS = 500;

export const CONVERSATION_MIN = 0.5;

export const SMALL_TALK_MAX = 0.5;

export const SUBSTANCE_MIN = 0.333;

export const SUBSTANCE_LEVELS = [
  "Nothing useful: only greetings, jokes, memes, emoji, copypasta or one-word reactions",
  "Little: social chatter with at most a passing mention of something useful",
  "Some: a short exchange that answers one question or shares one useful fact, link or decision",
  "A lot: a discussion of a problem, plan, decision or how-to with several useful contributions",
] as const;

export const REPLY_CHAIN_QUESTIONS = {
  conversation: noul(
    {
      question:
        "Do the people in `messages` hold a real conversation worth keeping on its own, in which they discuss a question, plan, decision, problem or piece of information and respond to each other?",
      context:
        "Each message lists the message it replies to in `reply_to`. When `thread_starter` is present, the first message replies to it and the starter is context for the exchange.",
    },
    {
      true: "People ask, answer, explain, plan, decide, disagree or share information about a specific subject, and the replies engage with what was said",
      false:
        "The messages are banter, jokes, greetings, memes, reactions or one-word replies, or nobody engages with what was said",
    },
  ),
  smallTalk: noul(
    "Is the exchange in `messages` only jokes, greetings, reactions, memes, emoji, copypasta or one-word replies such as lol, same or +1?",
    {
      true: "Nothing in `messages` asks, answers, explains, plans or shares anything of substance",
      false: "At least one message asks, answers, explains, plans or shares something of substance",
    },
  ),
  substance: score(
    "How much useful substance does the exchange in `messages` contain?",
    SUBSTANCE_LEVELS,
  ),
};

export interface ReplyChainThresholds {
  readonly conversationMin: number;
  readonly smallTalkMax: number;
  readonly substanceMin: number;
}

export const REPLY_CHAIN_THRESHOLDS: ReplyChainThresholds = {
  conversationMin: CONVERSATION_MIN,
  smallTalkMax: SMALL_TALK_MAX,
  substanceMin: SUBSTANCE_MIN,
};

export const normalizedSubstance = (level: number) => level / (SUBSTANCE_LEVELS.length - 1);

export const acceptsReplyChain = (
  answers: ReplyChainVerdictAnswers,
  thresholds: ReplyChainThresholds,
) =>
  answers.conversation >= thresholds.conversationMin &&
  answers.smallTalk <= thresholds.smallTalkMax &&
  answers.substance >= thresholds.substanceMin;

export const replyChainJevModel = Config.string("AI_CHAT_IMPORT_REPLY_CHAINS_JEV_MODEL").pipe(
  Config.withDefault(REPLY_CHAIN_JEV_DEFAULT_MODEL),
);
