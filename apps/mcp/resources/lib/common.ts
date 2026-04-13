import type { WidgetMetadata } from "mcp-use/react";
import type { CSPConfig } from "mcp-use/server";

interface CommonWidgetDefProps {
  invoking: string;
  invoked: string;
  connectDomains?: string[];
  resourceDomains?: string[];
  csp?: Partial<Omit<CSPConfig, "connectDomains" | "resourceDomains">>;
}

export const commonWidgetDef = ({
  invoking,
  invoked,
  connectDomains,
  resourceDomains,
  csp,
}: CommonWidgetDefProps) =>
  ({
    metadata: {
      invoking,
      invoked,
      csp: {
        ...(csp ?? {}),
        connectDomains: [
          "https://api.reintersect.com",
          "https://panopticon.reintersect.com",
          "https://dev.api-internal.corp.reintersect.com",
          "https://dev.panopticon-internal.corp.reintersect.com",
          ...(connectDomains ?? []),
        ],
        resourceDomains: [
          "https://fonts.googleapis.com",
          "https://fonts.gstatic.com",
          "https://dev.apollo.cdn-internal.corp.reintersect.com",
          "https://apollo.cdn.reintersect.com",
          "https://dev.aphrodite.cdn-internal.corp.reintersect.com",
          "https://aphrodite.cdn.reintersect.com",
          ...(resourceDomains ?? []),
        ],
      },
    },
  }) satisfies Partial<WidgetMetadata>;
