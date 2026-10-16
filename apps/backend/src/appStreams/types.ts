import type { ReintersectDocument } from "@reintersect/api";
import type { Option } from "effect";
import { Data } from "effect";

export type AppStreamEventBody = Data.TaggedEnum<{
  Markdown: { readonly markdown: string };
  Document: { readonly document: ReintersectDocument };
}>;

export const AppStreamEventBody = Data.taggedEnum<AppStreamEventBody>();

export type AppStreamSource = "reintersect" | "slack" | "github" | "app";

export type AppStreamDocumentType = "posts" | "comments";

export interface AppStreamPersona {
  readonly displayName: Option.Option<string>;
  readonly avatarUrl: Option.Option<string>;
}

export interface AppStreamEvent {
  readonly source: AppStreamSource;
  readonly title: Option.Option<string>;
  readonly body: AppStreamEventBody;
  readonly threadKey: Option.Option<string>;
  readonly persona: AppStreamPersona;
  readonly idempotencyKey: Option.Option<string>;
}

export interface StreamBodyInput {
  readonly contentType: string;
  readonly bytes: Uint8Array;
}

export interface PrepareStreamDocumentOptions {
  readonly body: AppStreamEventBody;
  readonly type: AppStreamDocumentType;
}
