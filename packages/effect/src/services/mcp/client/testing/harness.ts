import type { McpConnectorRow } from "#services/mcp/client/connector";
import type { FakeMcpConnection } from "./credentials";
import type { McpFixtureHost, RecordedMcpRequest } from "./fetch";
import type { FixtureSigningInstall } from "./prisma";
import { Layer } from "effect";
import { McpAppClients } from "#services/mcp/client/client";
import { McpCallTokenIssuerTestLayer } from "./callTokens";
import { makeFakeMcpCredentials } from "./credentials";
import { mcpClientEgressTestLayer, routedMcpFetch } from "./fetch";
import { mcpClientPrismaLayer } from "./prisma";

export interface McpClientHarnessOptions {
  readonly connectors: ReadonlyArray<McpConnectorRow>;
  readonly connections: ReadonlyArray<FakeMcpConnection>;
  readonly hosts: Readonly<Record<string, McpFixtureHost>>;
  readonly installs?: ReadonlyArray<FixtureSigningInstall>;
}

export const makeMcpClientHarness = ({
  connectors,
  connections,
  hosts,
  installs = [],
}: McpClientHarnessOptions) => {
  const requests: Array<RecordedMcpRequest> = [];
  const credentials = makeFakeMcpCredentials(connections);
  const egress = mcpClientEgressTestLayer(
    routedMcpFetch(hosts, (request) => {
      requests.push(request);
    }),
  );

  return {
    layer: McpAppClients.DefaultWithoutDependencies.pipe(
      Layer.provide(
        Layer.mergeAll(
          mcpClientPrismaLayer(connectors, installs),
          credentials.layer,
          egress,
          McpCallTokenIssuerTestLayer,
        ),
      ),
    ),
    requests: () => [...requests],
    refreshes: credentials.refreshes,
  };
};
