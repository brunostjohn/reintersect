import type { IntegrationReferenceBlock } from "@reintersect/effect/schema/externalReferences";
import type {
  BlockUiAttribution,
  IntegrationGrantedDetails,
} from "@reintersect/tiptap/isomorphic/blockUiView";
import type { Snippet } from "svelte";
import type { FromAdapter } from "#svelte/adapters/reactiveQuery.ts";
import type {
  IntegrationInsertTarget,
  IntegrationReferencePlacement,
} from "#svelte/editor/suggestions/slashMenu/integration/types.ts";

export type {
  IntegrationGrantedDetails,
  IntegrationWithheldAccess,
} from "@reintersect/tiptap/isomorphic/blockUiView";

export interface IntegrationAppArgs {
  readonly appId: string;
}

export interface IntegrationAppAdapter {
  readonly useApp: FromAdapter<BlockUiAttribution, IntegrationAppArgs | undefined>;
}

export interface IntegrationReferenceClaimRequest {
  readonly url: string;
  readonly target: IntegrationInsertTarget | undefined;
}

export interface IntegrationReferencePasteAdapter {
  readonly claimable: boolean;
  readonly claim: (
    request: IntegrationReferenceClaimRequest,
  ) => Promise<IntegrationReferencePlacement | undefined>;
}

export interface IntegrationReferenceTreeProps {
  readonly block: IntegrationReferenceBlock;
  readonly details: IntegrationGrantedDetails;
  readonly fallback: Snippet;
}
