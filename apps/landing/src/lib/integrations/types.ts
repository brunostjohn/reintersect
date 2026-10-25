import type { IntegrationGroupId } from "$lib/copy/integrations";

export interface IntegrationToolkit {
  slug: string;
  name: string;
  description: string;
  groups: readonly IntegrationGroupId[];
}

interface IntegrationGroupCount {
  id: IntegrationGroupId;
  count: number;
}

export interface IntegrationsCatalog {
  countLabel: string;
  toolkits: readonly IntegrationToolkit[];
}

export interface IntegrationsCatalogIndex {
  toolkits: readonly IntegrationToolkit[];
}

export interface IntegrationsPageData {
  countLabel: string;
  total: number;
  groups: readonly IntegrationGroupCount[];
  toolkits: readonly IntegrationToolkit[];
}

export interface ToolkitSearchOptions {
  toolkits: readonly IntegrationToolkit[];
  query: string;
  category: IntegrationGroupId | null;
}

export interface LogoBounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

export type LogoTone = "light" | "dark";

export type LogoFit =
  | { kind: "inset"; plate: LogoTone }
  | { kind: "fill"; bounds: LogoBounds; tile: LogoTone; matte: boolean };
