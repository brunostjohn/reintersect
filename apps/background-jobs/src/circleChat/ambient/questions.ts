import type { Array } from "effect";
import type { AmbientSignal } from "./types.ts";
import { noul } from "@reintersect/effect/services";
import { Config, Effect } from "effect";

export const AMBIENT_JEV_QUESTIONS_VERSION = "2026-10-22.1";

export const AMBIENT_JEV_DEFAULT_MODEL = "jev-1.13.0";

export const AMBIENT_JEV_STATE_EARLIER_MESSAGES = 10;

export const AMBIENT_JEV_STATE_LATEST_MESSAGES = 20;

export const AMBIENT_JEV_STATE_MESSAGE_MAX_CHARS = 500;

export const AMBIENT_JEV_STATE_TITLE_MAX_CHARS = 200;

export const AMBIENT_JEV_STATE_INSTRUCTIONS = 10;

export const AMBIENT_JEV_STATE_INSTRUCTION_MAX_CHARS = 400;

export const AMBIENT_SIGNAL_PRECEDENCE: Array.NonEmptyReadonlyArray<AmbientSignal> = [
  "incident",
  "revisit",
  "ask",
  "to_agent",
];

const STATE_CONTEXT =
  "`conversation` is one conversation in a team chat: its `title`, and `decided`, what the conversation already agreed, if anything. `earlier` lists the messages before the latest activity and `latest` lists the latest activity, both oldest first. Each message has a `position`, its `author`, its `text`, `reply_to` (the position of the message it answers, or null) and the emoji `reactions` it got. In `latest`, `new` marks the messages that just arrived. Reintersect is the team's AI teammate, and the messages it wrote have `author` Reintersect. `instructions` are standing requests people in this circle gave Reintersect about what to handle here.";

export const AMBIENT_JEV_QUESTIONS = {
  ask: noul(
    {
      question:
        "Does a `new` message ask a question, or ask for help, information or a decision, that nobody in the conversation has answered yet?",
      context: STATE_CONTEXT,
    },
    {
      true: "Someone asks for something that needs an answer, such as a fact, a pointer, a how-to or a choice, and no later message answers it",
      false:
        "No `new` message asks for anything, the question is rhetorical or a greeting, or a later message already answers it",
    },
  ),
  revisit: noul(
    {
      question:
        "Does a `new` message reopen something the conversation or the team already decided, by asking to change it, undo it or decide it again?",
      context: STATE_CONTEXT,
    },
    {
      true: "Someone questions, pushes back on or proposes changing a decision or an agreement, either `decided` or one made in an earlier message",
      false:
        "Nothing already decided is reopened: the messages discuss something new, carry out a decision or only mention it",
    },
  ),
  incident: noul(
    {
      question:
        "Does a `new` message report something broken, failing, down or urgent that needs someone to act soon?",
      context: STATE_CONTEXT,
    },
    {
      true: "Someone reports an outage, an error, a failing job or deploy, a problem customers can see, or flags something urgent",
      false: "Nothing is broken or urgent, or the problem is already fixed or only hypothetical",
    },
  ),
  to_agent: noul(
    {
      question: "Is a `new` message meant for Reintersect, even though it doesn't @mention it?",
      context: STATE_CONTEXT,
    },
    {
      true: "Someone speaks to Reintersect directly, asks it to do or look up something, follows up on a Reintersect message, or raises the kind of thing `instructions` ask Reintersect to handle",
      false:
        "The messages are meant for people in the conversation or for nobody in particular, and no `instructions` cover them",
    },
  ),
  handled: noul(
    {
      question: "Has someone already answered or taken on what the `new` messages raise?",
      context: STATE_CONTEXT,
    },
    {
      true: "A later message answers it or gives the fix or the pointer, or someone says they're on it, will handle it or are looking into it",
      false: "Nobody has answered it yet and nobody has said they'll take it on",
    },
  ),
  social: noul(
    {
      question: "Are the `new` messages social chatter rather than work?",
      context: STATE_CONTEXT,
    },
    {
      true: "Greetings, jokes, thanks, celebrations or small talk that need nothing from anyone",
      false: "They carry work: a question, a problem, a plan, a decision or a request",
    },
  ),
};

export const ambientJevModel = Config.string("AI_CIRCLE_AGENT_AMBIENT_JEV_MODEL").pipe(
  Config.withDefault(AMBIENT_JEV_DEFAULT_MODEL),
  Effect.orDie,
);
