import type { Snippet } from "svelte";
import type { ConnectorReference } from "#svelte/nodes/externalReference/useConnectorReference.svelte.ts";

export type ReferenceBlockAction = "chip" | "link" | "refresh" | "copy" | "remove";

export type ReferenceBlockMenuSnippet = Snippet<
  [reference: ConnectorReference, triggerClass: string | undefined]
>;

export interface ReferenceContextData {
  readonly hostKey: string;
  readonly externalRef: string;
  readonly status: string;
  readonly line: string | null;
  readonly quote: string | null;
}

export interface ReferenceHost {
  readonly postId?: string;
  readonly hostKey: string;
  readonly contexts: () => ReadonlyMap<string, ReferenceContextData>;
}

export interface ReferenceBlockAuthor {
  readonly name: string;
  readonly imageUrl?: string;
}
