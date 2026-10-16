import type { UIMessage } from "ai";
import type { AgentFixtureDataParts, AgentFixtureMetadata } from "./types";

export interface ScriptMultiChoiceReply {
  reply: string;
  replySubtitle: string;
  recommended?: boolean;
}

export interface ScriptMultiChoiceQuestion {
  title: string;
  subtitle?: string;
  replies: ScriptMultiChoiceReply[];
}

export type ScriptMultiChoiceAnswer =
  | { question: string; selected: "reply"; reply: string }
  | { question: string; selected: "userTyped"; answer: string }
  | { question: string; selected: "skipped" };

export type ScriptConnectionOutput =
  | { toolkitSlug: string; outcome: "connected" }
  | { toolkitSlug: string; outcome: "alreadyConnected" }
  | { toolkitSlug: string; outcome: "cancelled" }
  | { toolkitSlug: string; outcome: "failed"; reason: string };

export type AgentScriptTools = {
  multiChoice: {
    input: { questions: ScriptMultiChoiceQuestion[] };
    output: { answers: ScriptMultiChoiceAnswer[] };
  };
  createConnection: {
    input: { toolkitSlug: string; purpose: string };
    output: ScriptConnectionOutput;
  };
};

export type AgentScriptMessage = UIMessage<
  AgentFixtureMetadata,
  AgentFixtureDataParts,
  AgentScriptTools
>;

export type AgentScriptPart = AgentScriptMessage["parts"][number];
