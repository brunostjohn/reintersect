import type { IntegrationBlockRow } from "./types.ts";

export interface IntegrationBlockMirrorSource {
  readonly id: string;
  readonly revision: number;
  readonly final: boolean;
  readonly tree: unknown;
  readonly summary: string;
  readonly appName: string;
  readonly appSystem: boolean;
  readonly originWorkspaceName: string;
}

export const integrationBlockMirrorRow = (
  mirror: IntegrationBlockMirrorSource,
  iconUrl: string | undefined,
): IntegrationBlockRow => ({
  id: mirror.id,
  revision: mirror.revision,
  final: mirror.final,
  tree: mirror.tree,
  summary: mirror.summary,
  reopenable: false,
  canReopen: false,
  audienceSlots: [],
  staleAfter: null,
  readOnly: true,
  attribution: {
    name: mirror.appName,
    system: mirror.appSystem,
    workspace: mirror.originWorkspaceName,
    ...(iconUrl === undefined ? {} : { iconUrl }),
  },
});
