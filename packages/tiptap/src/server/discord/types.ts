import type { JSONContent } from "@tiptap/core";
import type { Option } from "effect";
import type { MentionAttrs, TiptapContentType } from "#isomorphic/index.ts";

export interface DiscordReferenceResource {
  readonly title: string | null;
}

export interface DiscordDecisionResource {
  readonly title: string;
  readonly status: "current" | "superseded";
}

export interface DiscordCallResource {
  readonly title: string | null;
}

export interface DiscordFileResource {
  readonly kind: "image" | "file" | "video";
  readonly name: string;
  readonly mimeType: string;
  readonly size: number;
  readonly url: string;
  readonly durationMs: number | null;
  readonly viewerUrl: string;
}

export interface DiscordRenderResources {
  readonly references: Readonly<Record<string, DiscordReferenceResource>>;
  readonly decisions: Readonly<Record<string, DiscordDecisionResource>>;
  readonly calls: Readonly<Record<string, DiscordCallResource>>;
  readonly files: Readonly<Record<string, DiscordFileResource>>;
}

export interface DiscordReplyTarget {
  readonly name: string;
  readonly userId: Option.Option<string>;
}

export interface TiptapToDiscordOptions {
  readonly type: TiptapContentType;
  readonly content: JSONContent;
  readonly title?: JSONContent;
  readonly viewUrl: string;
  readonly mentionLabel?: (mention: MentionAttrs) => string;
  readonly discordUserId?: (mention: MentionAttrs) => Option.Option<string>;
  readonly replyingTo?: DiscordReplyTarget;
  readonly resources?: DiscordRenderResources;
}

export interface DiscordRendering {
  readonly content: string;
  readonly allowedMentionUserIds: ReadonlyArray<string>;
  readonly lossy: boolean;
  readonly truncated: boolean;
}

export interface DiscordRenderContext {
  readonly viewUrl: string;
  readonly mentionLabel: (mention: MentionAttrs) => string;
  readonly discordUserId: (mention: MentionAttrs) => Option.Option<string>;
  readonly resources: DiscordRenderResources;
}

export interface InlineMark {
  readonly key: string;
  readonly rank: number;
  readonly open: string;
  readonly close: string;
}

export interface LinePrefix {
  readonly first: string;
  readonly rest: string;
}

export type UnitGap = "line" | "paragraph";

export interface Rendered<A> {
  readonly items: ReadonlyArray<A>;
  readonly unsupported: ReadonlyArray<string>;
}
