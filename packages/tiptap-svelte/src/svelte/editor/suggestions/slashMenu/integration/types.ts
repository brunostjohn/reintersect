import type { IntegrationReferenceStatus } from "@reintersect/effect/schema/externalReferences";
import type { IntegrationBlockAttrs } from "@reintersect/tiptap/isomorphic";
import type { CreateQueryOptions } from "@tanstack/svelte-query";

export type IntegrationInsertTarget =
  | { readonly kind: "circle"; readonly circleId: string; readonly conversationId?: string }
  | { readonly kind: "message"; readonly memberId: string };

export interface IntegrationSlashBlock {
  readonly type: string;
  readonly title: string;
  readonly description?: string;
  readonly needsInput: boolean;
}

export interface IntegrationSlashKind {
  readonly kind: string;
  readonly title: string;
  readonly hasBlock: boolean;
}

export interface IntegrationSlashApp {
  readonly appId: string;
  readonly installId: string;
  readonly slug: string;
  readonly name: string;
  readonly iconUrl?: string;
  readonly iconSrcset?: string;
  readonly dev: boolean;
  readonly blocks: ReadonlyArray<IntegrationSlashBlock>;
  readonly kinds: ReadonlyArray<IntegrationSlashKind>;
}

export interface IntegrationSearchResult {
  readonly url: string;
  readonly title: string;
  readonly subtitle?: string;
  readonly status?: IntegrationReferenceStatus;
}

export interface IntegrationSearchRequest {
  readonly appId: string;
  readonly kind: string;
  readonly query: string;
}

export interface IntegrationBlockInsertRequest {
  readonly app: IntegrationSlashApp;
  readonly block: IntegrationSlashBlock;
  readonly target: IntegrationInsertTarget;
}

export interface IntegrationReferenceRequest {
  readonly app: IntegrationSlashApp;
  readonly kind: IntegrationSlashKind;
  readonly result: IntegrationSearchResult;
  readonly target: IntegrationInsertTarget | undefined;
}

export interface IntegrationReferencePlacement {
  readonly identifier: string;
  readonly url: string;
}

export interface IntegrationSlashAdapter {
  readonly apps: ReadonlyArray<IntegrationSlashApp>;
  readonly insertBlock: (
    request: IntegrationBlockInsertRequest,
  ) => Promise<IntegrationBlockAttrs | undefined>;
  readonly searchQueryOptions: (
    request: IntegrationSearchRequest,
  ) => CreateQueryOptions<ReadonlyArray<IntegrationSearchResult>, Error>;
  readonly resolveReference: (
    request: IntegrationReferenceRequest,
  ) => Promise<IntegrationReferencePlacement | undefined>;
}

export interface IntegrationSearchMatch {
  readonly app: IntegrationSlashApp;
  readonly query: string;
}

export type IntegrationCommandOptionType =
  | "string"
  | "integer"
  | "number"
  | "boolean"
  | "choice"
  | "member"
  | "circle"
  | "appObject";

export interface IntegrationCommandChoice {
  readonly value: string;
  readonly label: string;
}

export interface IntegrationCommandOption {
  readonly name: string;
  readonly description: string;
  readonly type: IntegrationCommandOptionType;
  readonly required: boolean;
  readonly choices?: ReadonlyArray<IntegrationCommandChoice>;
  readonly objectKind?: string;
}

export interface IntegrationSlashCommand {
  readonly name: string;
  readonly description: string;
  readonly options: ReadonlyArray<IntegrationCommandOption>;
}

export interface IntegrationCommandApp {
  readonly appId: string;
  readonly installId: string;
  readonly slug: string;
  readonly name: string;
  readonly iconUrl?: string;
  readonly iconSrcset?: string;
  readonly dev: boolean;
  readonly commands: ReadonlyArray<IntegrationSlashCommand>;
}

export interface IntegrationCommandPick {
  readonly app: IntegrationCommandApp;
  readonly command: IntegrationSlashCommand;
}

export interface IntegrationCommandHost {
  readonly apps: ReadonlyArray<IntegrationCommandApp>;
  readonly choose: (pick: IntegrationCommandPick) => void;
}

export type IntegrationCommandValue =
  | string
  | number
  | boolean
  | { readonly kind: "member"; readonly memberId: string; readonly name: string }
  | { readonly kind: "circle"; readonly circleId: string; readonly name: string }
  | { readonly kind: "appObject"; readonly id: string; readonly title: string };
