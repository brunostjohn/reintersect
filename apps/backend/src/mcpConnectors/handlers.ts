import { logRpcFailure } from "#utils/rpcFailures";
import { addMcpConnector } from "./add";
import { disconnectMcpConnection } from "./disconnect";
import { McpConnectorsRPC } from "./rpc";
import { listMcpConnectorSnapshots, refreshMcpConnectorSnapshot } from "./snapshots";
import { startMcpConnection } from "./startConnection";
import { removeMcpConnector, setMcpConnectorEnabled } from "./status";
import { updateMcpConnectorTools } from "./tools";

const logFailure = logRpcFailure({
  scope: "mcpConnectors",
  infrastructureTags: ["DbError", "GenericError", "McpOAuthStorageError"],
});

export const McpConnectorsRPCLive = McpConnectorsRPC.toLayer({
  AddMcpConnector: (payload) => addMcpConnector(payload).pipe(logFailure("add")),
  ListMcpConnectorSnapshots: () => listMcpConnectorSnapshots.pipe(logFailure("listSnapshots")),
  UpdateMcpConnectorTools: (payload) =>
    updateMcpConnectorTools(payload).pipe(logFailure("updateTools")),
  SetMcpConnectorEnabled: (payload) =>
    setMcpConnectorEnabled(payload).pipe(logFailure("setEnabled")),
  RemoveMcpConnector: ({ connectorId }) =>
    removeMcpConnector(connectorId).pipe(logFailure("remove")),
  RefreshMcpConnectorSnapshot: ({ connectorId }) =>
    refreshMcpConnectorSnapshot(connectorId).pipe(logFailure("refreshSnapshot")),
  DisconnectMcpConnection: ({ connectorId }) =>
    disconnectMcpConnection(connectorId).pipe(logFailure("disconnect")),
  StartMcpConnection: (payload) => startMcpConnection(payload).pipe(logFailure("startConnection")),
});
