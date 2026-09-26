import type {
  ConnectorResourceState,
  ExternalReferenceDetails,
  LinearIssueSearchFilter,
} from "@reintersect/effect/schema";
import type { ExternalReferenceAttrs } from "@reintersect/tiptap/isomorphic";
import type { Editor, Range } from "@tiptap/core";
import type { SuggestionKeyDownProps } from "@tiptap/suggestion";
import type { Component } from "svelte";
import type { SlashMenuItem } from "#svelte/editor/suggestions/slashMenu/types.ts";
import type {
  ExternalReferenceAdapter,
  ExternalReferenceProvider,
} from "#svelte/nodes/externalReference/types.ts";

export interface ReferenceIdentity {
  readonly identifier: string;
  readonly url: string | undefined;
  readonly title: string;
}

export interface ReferenceChipInput {
  readonly attrs: ExternalReferenceAttrs;
  readonly details: ExternalReferenceDetails | undefined;
  readonly state: ConnectorResourceState | undefined;
}

export interface ReferenceChip {
  readonly text: string;
  readonly pill: string | undefined;
}

export interface ReferenceSettingsCopy {
  readonly connectAction: string;
  readonly connectPurpose: string;
  readonly adminRequired: string;
  readonly rateLimited: string;
}

export interface ReferenceCardCopy {
  readonly objectName: string;
  readonly inaccessible: string;
  readonly removed: string;
  readonly removedSettings: boolean;
}

export interface ReferenceCardProps {
  readonly details: ExternalReferenceDetails;
}

export interface ReferenceExcerpt {
  readonly text: string;
  readonly source: "page" | "note";
}

export interface ReferenceBlockBodyProps {
  readonly details: ExternalReferenceDetails;
  readonly excerpt: ReferenceExcerpt | undefined;
  readonly now: number;
}

export interface ReferenceBlockTitleProps {
  readonly details: ExternalReferenceDetails;
  readonly href: string;
  readonly fallback: string;
}

export interface ReferenceChipIconProps {
  readonly attrs: ExternalReferenceAttrs;
  readonly details: ExternalReferenceDetails | undefined;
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

export interface ReferenceProvider {
  readonly label: string;
  readonly Icon: Component;
  readonly ChipIcon?: Component<ReferenceChipIconProps>;
  readonly Card: Component<ReferenceCardProps>;
  readonly Block?: Component<ReferenceBlockBodyProps>;
  readonly BlockTitle?: Component<ReferenceBlockTitleProps>;
  readonly typeLabel: (attrs: ExternalReferenceAttrs) => string;
  readonly detailLabel: (details: ExternalReferenceDetails) => string;
  readonly detailIdentity: (details: ExternalReferenceDetails) => ReferenceIdentity;
  readonly chip: (input: ReferenceChipInput) => ReferenceChip;
  readonly settingsCopy: ReferenceSettingsCopy;
  readonly cardCopy: (attrs: ExternalReferenceAttrs) => ReferenceCardCopy;
  readonly slashCommand?: ReferenceSlashCommand;
}

export type ReferenceProviders = Record<ExternalReferenceProvider, ReferenceProvider>;
