import type {
  PublicLinkEncoded,
  PublicStoryQuoteAttrsSchema,
} from "@reintersect/effect/types/publicLink";
import type { JSONContent } from "@tiptap/core";

export type PublicStoryLinkWire = Extract<PublicLinkEncoded, { readonly kind: "story" }>;

export type PublicStoryPayloadWire = PublicStoryLinkWire["payload"];

export type PublicStoryBlockWire = PublicStoryPayloadWire["blocks"][number];

export type PublicStoryRegionWire = PublicStoryBlockWire["region"];

export type PublicStoryFilesWire = PublicStoryPayloadWire["resources"]["files"];

export type PublicStoryProseWire = Extract<PublicStoryBlockWire, { readonly _tag: "prose" }>;

export type PublicStoryRunWire = Extract<PublicStoryBlockWire, { readonly _tag: "messageRun" }>;

export type PublicStoryAgentRunWire = Extract<PublicStoryBlockWire, { readonly _tag: "agentRun" }>;

export type PublicStoryConversationsWire = Extract<
  PublicStoryBlockWire,
  { readonly _tag: "conversations" }
>;

export type PublicStoryDecisionsWire = Extract<
  PublicStoryBlockWire,
  { readonly _tag: "decisions" }
>;

export type PublicStoryMessageWire = PublicStoryRunWire["messages"][number];

export type PublicStoryMemoWire = NonNullable<PublicStoryMessageWire["memos"]>[number];

export type PublicStoryMemoLineWire = PublicStoryMemoWire["lines"][number];

export interface PublicStoryMemoTurn {
  readonly key: number;
  readonly speaker: string;
  readonly text: string;
}

export type PublicStoryQuoteAttrsWire = typeof PublicStoryQuoteAttrsSchema.Encoded;

export type PublicStoryHeading = "now" | "history";

export type PublicStorySpace = "first" | "paragraph" | "loose" | "block" | "section";

export type PublicStoryProsePart =
  | { readonly _tag: "document"; readonly key: string; readonly content: JSONContent }
  | {
      readonly _tag: "quote";
      readonly key: string;
      readonly attrs: PublicStoryQuoteAttrsWire;
      readonly content: JSONContent;
    };

export type PublicStoryEntryBlock =
  | {
      readonly _tag: "prose";
      readonly block: PublicStoryProseWire;
      readonly parts: ReadonlyArray<PublicStoryProsePart>;
    }
  | { readonly _tag: "messageRun"; readonly block: PublicStoryRunWire }
  | { readonly _tag: "agentRun"; readonly block: PublicStoryAgentRunWire }
  | { readonly _tag: "conversations"; readonly block: PublicStoryConversationsWire }
  | { readonly _tag: "decisions"; readonly block: PublicStoryDecisionsWire };

export interface PublicStoryEntry {
  readonly key: string;
  readonly region: PublicStoryRegionWire;
  readonly heading: PublicStoryHeading | null;
  readonly space: PublicStorySpace;
  readonly shown: PublicStoryEntryBlock;
}
