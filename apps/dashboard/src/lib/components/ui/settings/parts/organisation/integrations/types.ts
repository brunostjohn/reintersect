import type { IntegrationProviderValue } from "@reintersect/backend/schema";
import type { QueryResultType } from "@reintersect/database/zero";
import type { queries } from "@reintersect/zero";
import type { Component } from "svelte";
import type { SVGAttributes } from "svelte/elements";

export interface WorkspaceIntegrationDefinition {
  readonly provider: IntegrationProviderValue;
  readonly title: string;
  readonly description: string;
  readonly icon: Component<SVGAttributes<SVGSVGElement>>;
}

export type WorkspaceIntegrationQueryRow = QueryResultType<
  typeof queries.integrations.workspaceIntegrations
>[number];
