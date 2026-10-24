import { Tool, Toolkit } from "@effect/ai";
import { InvocationStatus } from "@reintersect/effect/ai";
import { Schema } from "effect";
import { CircleRunAgentSchema } from "./writeTypes";

export const OutcomeRecorded = Schema.Struct({ recorded: Schema.Boolean, message: Schema.String });

export type OutcomeRecorded = typeof OutcomeRecorded.Type;

const boundedText = (maxLength: number, description: string) =>
  Schema.String.pipe(
    Schema.minLength(1),
    Schema.maxLength(maxLength),
    Schema.annotations({ description, jsonSchema: {} }),
  );

export const Reply = Tool.make("Reply", {
  description:
    "Post your answer in the conversation and end the turn. Use it for a short answer, including after up to three small actions or memory changes, and state only what tool results confirmed.",
  parameters: {
    message: boundedText(
      2000,
      "The answer to post in markdown, as short as the answer allows, written for everyone in the circle.",
    ),
  },
  success: OutcomeRecorded,
})
  .annotate(Tool.Title, "Reply")
  .annotate(InvocationStatus, { invoking: "Writing a reply", invoked: "Wrote a reply" })
  .annotate(Tool.Readonly, false)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, true)
  .annotate(Tool.OpenWorld, false);

export const React = Tool.make("React", {
  description:
    "React with one emoji to the message that started this turn, post nothing, and end the turn. Use it only when a reply in your thread thanks or praises you, or a mention is pure thanks or acknowledgement, never instead of an answer.",
  parameters: {
    emoji: boundedText(
      64,
      "One emoji: a unicode emoji character, a standard shortcode such as :thumbsup:, or the name of a custom emoji this circle can use. Prefer one the message doesn't already use or have as a reaction.",
    ),
  },
  success: OutcomeRecorded,
})
  .annotate(Tool.Title, "React")
  .annotate(InvocationStatus, { invoking: "Reacting", invoked: "Reacted" })
  .annotate(Tool.Readonly, false)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, true)
  .annotate(Tool.OpenWorld, false);

export const StartChat = Tool.make("StartChat", {
  description:
    "Move this thread into a new chat with you, put your answer there, and end the turn. The thread gets one short line with a link to the chat. Use it only when someone asks to continue in a chat.",
  parameters: {
    message: boundedText(
      4000,
      "Your answer to the request in markdown. It becomes your first message in the new chat.",
    ),
  },
  success: OutcomeRecorded,
})
  .annotate(Tool.Title, "Start Chat")
  .annotate(InvocationStatus, { invoking: "Starting a chat", invoked: "Started a chat" })
  .annotate(Tool.Readonly, false)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, true)
  .annotate(Tool.OpenWorld, false);

export const StartRun = Tool.make("StartRun", {
  description:
    "Hand the request to a run that does the work, and end the turn. Use it when the request needs more than three changes in connected apps, more than three memory changes, anything touching code or a repository, going through many conversations, or work too large for one reply. Use it as well whenever the member asks for Claude Code or Codex to do the work.",
  parameters: {
    acknowledgement: boundedText(
      200,
      'One short sentence posted above the run, saying what it will do, for example "Starting a run to draft the incident timeline."',
    ),
    brief: boundedText(
      4000,
      "Everything the run needs to do the work: the goal, the specifics from the request and the conversation, and what finished looks like.",
    ),
    agent: Schema.optional(
      CircleRunAgentSchema.pipe(
        Schema.annotations({
          description:
            "Who does the run. Set it only when the member explicitly asks for Claude Code (claudeCode) or Codex (codex) to do this work. Leave it out otherwise, and Reintersect does the run.",
        }),
      ),
    ),
  },
  success: OutcomeRecorded,
})
  .annotate(Tool.Title, "Start Run")
  .annotate(InvocationStatus, { invoking: "Starting a run", invoked: "Started a run" })
  .annotate(Tool.Readonly, false)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, true)
  .annotate(Tool.OpenWorld, false);

export const StartDecision = Tool.make("StartDecision", {
  description:
    "Start a Decision for this conversation and end the turn. Use it only when someone asks to decide, resolve or settle what the conversation has agreed.",
  success: OutcomeRecorded,
})
  .annotate(Tool.Title, "Start Decision")
  .annotate(InvocationStatus, { invoking: "Starting a decision", invoked: "Started a decision" })
  .annotate(Tool.Readonly, false)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, true)
  .annotate(Tool.OpenWorld, false);

export const StayQuiet = Tool.make("StayQuiet", {
  description:
    "Post nothing and end the turn. Use it only when the latest reply in your thread is plainly meant for a teammate rather than for you.",
  success: OutcomeRecorded,
})
  .annotate(Tool.Title, "Stay Quiet")
  .annotate(InvocationStatus, { invoking: "Staying quiet", invoked: "Stayed quiet" })
  .annotate(Tool.Readonly, false)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, true)
  .annotate(Tool.OpenWorld, false);

export const OpenSharedConversation = Tool.make("OpenSharedConversation", {
  description:
    "Open a shared conversation for the two conversations in the overlap material, post your opener there, and end the turn. Each of the two conversations gets a short note that links to it. Mention only the people the material lists as driving the work, at most 3.",
  parameters: {
    title: boundedText(
      200,
      "A short title for the shared conversation that names the work both sides share.",
    ),
    opener: boundedText(
      2000,
      "The first message in markdown: why both sides are here, what each side is doing with a link to each conversation, and who should look.",
    ),
  },
  success: OutcomeRecorded,
})
  .annotate(Tool.Title, "Open Shared Conversation")
  .annotate(InvocationStatus, {
    invoking: "Opening a shared conversation",
    invoked: "Opened a shared conversation",
  })
  .annotate(Tool.Readonly, false)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, true)
  .annotate(Tool.OpenWorld, false);

export const OutcomeToolkit = Toolkit.make(
  Reply,
  React,
  StartChat,
  StartRun,
  StartDecision,
  OpenSharedConversation,
  StayQuiet,
);
