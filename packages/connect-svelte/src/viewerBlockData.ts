import type {
  BlockUiAttribution,
  IntegrationAppArgs,
  IntegrationBlockRow,
  IntegrationBlockTally,
} from "@reintersect/tiptap-svelte/integrationBlocks";
import type { ViewIntegrationBlock, ViewResources } from "./types";
import { Array, Option, pipe, Record } from "effect";
import { resolveBackendUrl } from "./backendUrl";

export interface ViewerBlockLookup {
  readonly resources: ViewResources;
  readonly blockId: string;
}

const blockOf = ({ resources, blockId }: ViewerBlockLookup) =>
  Record.get(resources.integrationBlocks ?? {}, blockId);

const attributionOf = ({ name, iconUrl, workspaceName, system }: ViewIntegrationBlock["app"]) =>
  ({
    name,
    system,
    ...(iconUrl === null ? {} : { iconUrl }),
    ...(workspaceName === null ? {} : { workspace: workspaceName }),
  }) satisfies BlockUiAttribution;

export const viewerBlockRow = (lookup: ViewerBlockLookup) =>
  pipe(
    blockOf(lookup),
    Option.map(
      (block): IntegrationBlockRow => ({
        id: lookup.blockId,
        revision: block.revision,
        final: block.final,
        tree: block.tree,
        summary: block.summary,
        reopenable: false,
        canReopen: false,
        audienceSlots: [],
        staleAfter: null,
        attribution: attributionOf(block.app),
      }),
    ),
    Option.getOrUndefined,
  );

export const viewerBlockTallies = (lookup: ViewerBlockLookup) =>
  pipe(
    blockOf(lookup),
    Option.map(({ tallies }) =>
      Array.map(tallies, (tally): IntegrationBlockTally => ({ ...tally, voters: [] })),
    ),
    Option.getOrUndefined,
  );

export interface ViewerBlockAssetOptions {
  readonly resources: ViewResources;
  readonly backendUrl: string;
  readonly assetId: string;
}

export const viewerBlockAssetUrl = ({ resources, backendUrl, assetId }: ViewerBlockAssetOptions) =>
  pipe(
    Record.values(resources.integrationBlocks ?? {}),
    Array.findFirst(({ assets }) => Record.get(assets, assetId)),
    Option.map((path) => resolveBackendUrl(backendUrl, path)),
    Option.getOrUndefined,
  );

export const viewerIntegrationApp = (
  resources: ViewResources,
  args: IntegrationAppArgs | undefined,
) =>
  pipe(
    Option.fromNullable(args),
    Option.flatMap(({ appId }) =>
      Array.findFirst(
        Record.values(resources.integrationBlocks ?? {}),
        ({ app }) => app.id === appId,
      ),
    ),
    Option.map(({ app }) => attributionOf(app)),
    Option.getOrUndefined,
  );
