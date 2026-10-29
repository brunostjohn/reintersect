import type { LinearIssueSearchFilter } from "@reintersect/effect/schema";
import type { Editor, Range } from "@tiptap/core";
import type { SuggestionKeyDownProps } from "@tiptap/suggestion";
import type { Component } from "svelte";
import type {
  ExternalReferenceAdapter,
  ExternalReferenceProvider,
} from "#svelte/nodes/externalReference/types.ts";

export interface SlashMenuCommandOption {
  readonly name: string;
  readonly required: boolean;
}

export type SlashMenuItemKind = "format" | "command" | "block" | "reference";

export interface SlashMenuItem {
  title: string;
  description: string;
  alias: string[];
  icon: Component;
  readonly kind?: SlashMenuItemKind;
  readonly key?: string;
  readonly iconUrl?: string;
  readonly iconSrcset?: string;
  readonly detail?: string;
  readonly commandOptions?: ReadonlyArray<SlashMenuCommandOption>;
  readonly available?: () => boolean;
  command: (props: { editor: Editor; range: Range }) => void;
}

export interface SlashCommandOptions {
  contexts: Map<unknown, unknown>;
  items: SlashMenuItem[];
  menuLabel: string;
  dismissWhenEmpty: boolean;
  excludedNodes: ReadonlyArray<string>;
}

export interface ReferenceSearchProps {
  readonly editor: Editor;
  readonly range: Range;
  readonly adapter: ExternalReferenceAdapter;
  readonly query: string;
  readonly dismiss: () => void;
  filter?: LinearIssueSearchFilter;
}

export interface ReferenceSearchExports {
  readonly onKeyDown: (props: Pick<SuggestionKeyDownProps, "event">) => boolean;
}

export interface ReferenceSearchAvailability {
  readonly adapter: ExternalReferenceAdapter | undefined;
  readonly zero: boolean;
}

export interface ReferenceSlashCommand {
  readonly provider: ExternalReferenceProvider;
  readonly item: SlashMenuItem;
  readonly parseQuery: (query: string) => string | undefined;
  readonly available: (availability: ReferenceSearchAvailability) => boolean;
  readonly Search: Component<ReferenceSearchProps, ReferenceSearchExports>;
}
