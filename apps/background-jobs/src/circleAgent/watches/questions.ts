import { noul } from "@reintersect/effect/services";
import { Config, Effect, Option } from "effect";

export const WATCH_JEV_QUESTIONS_VERSION = "2026-10-22.1";

export const WATCH_JEV_MODEL = "jev-1.13.0";

export const WATCH_JEV_STATE_MESSAGES = 8;

export const WATCH_JEV_STATE_MESSAGE_MAX_CHARS = 500;

export const WATCH_FIXTURE_VERDICT_ENV = "CIRCLE_AGENT_WATCH_FIXTURE_VERDICT";

export const WATCH_JEV_QUESTIONS = {
  about: noul(
    {
      question: "Is this conversation about the watched topic?",
      context:
        "`watch` is what a circle asked Reintersect to look out for: `topic` names it, `description` says what counts, and `terms` lists words people may use for it. `conversation` is a conversation in another circle: its `title` and its latest `messages`, oldest first.",
    },
    {
      true: "The conversation is about the watched topic as `description` defines it, even when it uses none of the `terms`",
      false:
        "The conversation is about something else, or only mentions a term or the topic in passing",
    },
  ),
};

const FIXTURE_VERDICT = Config.option(
  Config.literal("match", "noMatch", "unavailable")(WATCH_FIXTURE_VERDICT_ENV),
);

const APP_STAGE = Config.string("APP_STAGE").pipe(Config.withDefault(""));

const IN_PLAYWRIGHT = Config.boolean("IN_PLAYWRIGHT").pipe(Config.withDefault(false));

export const watchFixtureVerdict = Effect.gen(function* () {
  const verdict = yield* FIXTURE_VERDICT;
  const stage = yield* APP_STAGE;
  const inPlaywright = yield* IN_PLAYWRIGHT;

  return Option.filter(verdict, () => stage === "local-dev" || inPlaywright);
}).pipe(Effect.orDie);
