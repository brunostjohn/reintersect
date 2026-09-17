import type { AiSdkChat } from "@shadcn/helpers/ai-sdk";
import type { AgentScriptMessage, ScriptMultiChoiceQuestion } from "./scriptTypes";
import { createChat } from "@shadcn/helpers/ai-sdk";
import { AGENT_ERROR_PART_ID, agentErrorData } from "./errors";
import { prose } from "./markdown";

export type AgentScriptChat = AiSdkChat<AgentScriptMessage>;

const SCRIPT_NOW = "2026-01-01T12:00:00.000Z";

const scriptChat = (key: string) =>
  createChat<AgentScriptMessage>({
    now: SCRIPT_NOW,
    messageIdPrefix: `script${key}m`,
    toolCallIdPrefix: `script${key}t`,
  });

export const happyPathScript = () =>
  scriptChat("happy")
    .user("Summarise what changed in the billing pipeline this week.")
    .assistant(({ writer }) => {
      writer
        .reasoning(
          "**The billing changes**\n\nThree merged branches touch invoicing, and only one of them changes behaviour.",
        )
        .text(
          "Two of the three merged branches were refactors. The behavioural change is that failed card retries now back off over four hours instead of forty minutes.\n\nNothing else in the pipeline changed shape.",
        );
    })
    .user("Turn that into a message I can post to the team.")
    .assistant(
      "Heads up: card-retry backoff moved from 40 minutes to 4 hours. Everything else in this week's billing merges was refactoring — no behaviour changes.",
    );

export const toolCallScript = () =>
  scriptChat("tool")
    .user("What am I supposed to be working on today?")
    .assistant(({ writer }) => {
      writer.reasoning(
        "**Checking your tracker**\n\nThe sprint board is the source of truth here, so the tracker connection comes first.",
      );
      writer.tool("createConnection", {
        input: { toolkitSlug: "linear", purpose: "read the issues assigned to you this sprint" },
        output: { toolkitSlug: "linear", outcome: "alreadyConnected" },
      });
      writer.text(
        "You have two issues in flight: the invoice-export timeout and the webhook signature rotation. The export timeout is marked urgent.",
      );
    });

export const errorRetryScript = () =>
  scriptChat("retry")
    .user("Draft the release notes for 2.14.")
    .assistant(({ writer }) => {
      writer
        .text("Starting from the merged changelog entries.", { mode: "instant" })
        .data({
          type: "data-agentError",
          id: AGENT_ERROR_PART_ID,
          data: agentErrorData({
            kind: "provider-overloaded",
            phase: "retrying",
            extras: { attempt: 1, maxAttempts: 3 },
          }),
        })
        .sleep(1200)
        .data({
          type: "data-agentError",
          id: AGENT_ERROR_PART_ID,
          data: agentErrorData({ kind: "provider-overloaded", phase: "recovered" }),
        })
        .text(
          "\n\n2.14 ships three fixes: the invoice-export timeout, the webhook signature rotation, and the stale trial banner.",
        );
    });

export const failedTurnScript = () =>
  scriptChat("failedturn")
    .user("Keep going with the migration writeup.")
    .assistant(({ writer }) => {
      writer.data({
        type: "data-agentError",
        id: AGENT_ERROR_PART_ID,
        data: agentErrorData({
          kind: "provider-usage-limit",
          phase: "failed",
          extras: { retryable: true },
        }),
      });
    });

export const streamErrorScript = () =>
  scriptChat("streamerror")
    .user("Rewrite the onboarding email.")
    .error("The stream was cut before the model finished.");

const CHOICE_QUESTIONS: ScriptMultiChoiceQuestion[] = [
  {
    title: "Which tone should the announcement take?",
    subtitle: "It goes to the whole workspace, not just engineering.",
    replies: [
      {
        reply: "Matter-of-fact",
        replySubtitle: "Short, no framing, just the change itself.",
        recommended: true,
      },
      { reply: "Celebratory", replySubtitle: "Leads with the win, then the details." },
    ],
  },
];

export const pausedChoiceScript = () =>
  scriptChat("choice")
    .user("Announce the new billing behaviour.")
    .assistant(({ writer }) => {
      writer.text("One thing to settle before I write it.");
      writer.tool("multiChoice", { input: { questions: CHOICE_QUESTIONS } });
    })
    .assistant(({ writer }) => {
      writer.text(
        "Done — posted below. It leads with the change itself and keeps the framing to one line.",
      );
    });

export const slowStreamScript = () =>
  scriptChat("slow")
    .user("Walk me through the whole retry ladder in detail.")
    .assistant(({ writer }) => {
      writer
        .reasoning(
          "**The retry ladder**\n\nEach attempt doubles the backoff and jitters it, which keeps a provider outage from synchronising every open conversation.",
        )
        .text(prose({ paragraphs: 6, seed: 3 }));
    });

export interface AgentScript {
  label: string;
  description: string;
  build: () => AgentScriptChat;
}

export const AGENT_SCRIPTS = {
  happyPath: {
    label: "Happy path",
    description: "Two turns of reasoning and prose.",
    build: happyPathScript,
  },
  toolCall: {
    label: "Tool call",
    description: "A resolved connection tool between reasoning and prose.",
    build: toolCallScript,
  },
  errorRetry: {
    label: "Retry then recover",
    description: "An in-band agent error that retries and recovers mid-turn.",
    build: errorRetryScript,
  },
  failedTurn: {
    label: "Failed turn",
    description: "A turn that ends on a failed agent error card.",
    build: failedTurnScript,
  },
  streamError: {
    label: "Stream error",
    description: "A stream that dies and surfaces the transport error card.",
    build: streamErrorScript,
  },
  pausedChoice: {
    label: "Paused on choice",
    description: "Blocks the composer on a pending multiChoice question.",
    build: pausedChoiceScript,
  },
  slowStream: {
    label: "Slow stream",
    description: "Long reasoning and prose, paced by the transport delay.",
    build: slowStreamScript,
  },
} as const satisfies Record<string, AgentScript>;

export type AgentScriptKey = keyof typeof AGENT_SCRIPTS;
