import type { AgentBlockAttrs, IntegrationBlockAttrs } from "@reintersect/tiptap/isomorphic";
import type { Option } from "effect";
import { Data, Schema } from "effect";

export interface ReplyMember {
  readonly id: string;
  readonly name: string;
}

export interface ReplyCircle {
  readonly id: string;
  readonly name: string;
}

export type ReplyActionState = "succeeded" | "failed" | "unknown";

export type ReplyActionFailureCategory =
  | "not_connected"
  | "no_permission"
  | "rejected"
  | "timeout"
  | "unknown";

export type MemoryChangeKind = "remember" | "forget";

export type MemoryLineEnding = ":" | ".";

export interface ReplyActionEntry {
  readonly toolkitSlug: string | null;
  readonly state: ReplyActionState;
  readonly targetUrl: string | null;
  readonly targetRef: string | null;
  readonly failureCategory: ReplyActionFailureCategory | null;
  readonly member: ReplyMember;
}

export interface ReplyMemoryEntry {
  readonly circle: ReplyCircle;
  readonly fact: string | null;
}

export interface ReplyPairMemoryEntry {
  readonly fact: string | null;
}

export type ReplyFooterEntry = Data.TaggedEnum<{
  action: ReplyActionEntry;
  remembered: ReplyMemoryEntry;
  forgot: ReplyMemoryEntry;
  rememberedForPair: ReplyPairMemoryEntry;
  forgotForPair: ReplyPairMemoryEntry;
  memoryChangeFailed: { readonly kind: MemoryChangeKind };
  line: { readonly text: string };
  call: { readonly url: string };
  integrationBlock: { readonly attrs: IntegrationBlockAttrs };
  attention: { readonly member: ReplyMember };
}>;

export const ReplyFooterEntry = Data.taggedEnum<ReplyFooterEntry>();

export interface AgentReplyDocumentOptions {
  readonly markdown: Option.Option<string>;
  readonly block: Option.Option<AgentBlockAttrs>;
  readonly footer: ReadonlyArray<ReplyFooterEntry>;
}

export class EmptyAgentReplyError extends Schema.TaggedError<EmptyAgentReplyError>()(
  "EmptyAgentReplyError",
  {},
) {}

export class InvalidAgentReplyError extends Schema.TaggedError<InvalidAgentReplyError>()(
  "InvalidAgentReplyError",
  {},
) {}
