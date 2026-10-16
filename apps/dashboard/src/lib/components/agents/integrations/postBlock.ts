import type { IntegrationInsertOutput } from "@reintersect/background-jobs/ai/integrations";
import type { IntegrationBlockPreviews } from "$lib/components/editor/adapters/integrationBlockPreviews.svelte";
import { documentNode, makeIntegrationBlockNode } from "@reintersect/tiptap/isomorphic";
import { composerState } from "$lib/components/composer/composerState.svelte";

type PreparedBlock = Extract<IntegrationInsertOutput, { status: "inserted" }>;

export interface PostPreparedBlockOptions {
  readonly prepared: PreparedBlock;
  readonly circleId: string | undefined;
  readonly previews: IntegrationBlockPreviews | undefined;
}

export const postPreparedBlock = ({ prepared, circleId, previews }: PostPreparedBlockOptions) => {
  previews?.remember({
    blockId: prepared.block.blockId,
    revision: prepared.revision,
    summary: prepared.block.summary,
    tree: prepared.tree,
  });
  composerState.openFrom({
    entrypoint: "agent_block",
    circleId,
    content: documentNode([makeIntegrationBlockNode(prepared.block)]),
  });
};
