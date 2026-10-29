import { Schema } from "effect";

export const ReferenceContextStatusSchema = Schema.Literal("pending", "ready", "skipped", "failed");

export type ReferenceContextStatus = Schema.Schema.Type<typeof ReferenceContextStatusSchema>;

export const ReferenceContextModelSkipSchema = Schema.Literal(
  "title_says_it",
  "thread_too_thin",
  "page_unrelated",
  "nothing_to_add",
);

export type ReferenceContextModelSkip = Schema.Schema.Type<typeof ReferenceContextModelSkipSchema>;

export const ReferenceContextReasonSchema = Schema.Literal(
  ...ReferenceContextModelSkipSchema.literals,
  "record_gone",
  "no_content",
  "post_cap",
  "workspace_cap",
  "generation",
  "timeout",
  "invariant_sentences",
  "invariant_length",
  "invariant_title",
  "invariant_banned",
  "invariant_empty",
  "voice_taken",
);

export type ReferenceContextReason = Schema.Schema.Type<typeof ReferenceContextReasonSchema>;

export const ReferenceKindSchema = Schema.Literal(
  "pull_request",
  "issue",
  "run",
  "job",
  "repository",
  "file",
  "linear_issue",
  "linear_project",
  "linear_cycle",
  "meeting_notes",
  "web_page",
  "conversation",
  "message",
  "decision",
  "agent_chat",
  "call",
  "story",
  "person",
  "circle",
  "integration_item",
);

export type ReferenceKind = Schema.Schema.Type<typeof ReferenceKindSchema>;

export const ReferenceProviderSlugSchema = Schema.Literal(
  "github",
  "linear",
  "granola",
  "web",
  "reintersect",
  "integration",
);

export type ReferenceProviderSlug = Schema.Schema.Type<typeof ReferenceProviderSlugSchema>;
