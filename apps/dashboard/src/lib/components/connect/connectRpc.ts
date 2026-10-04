import { RpcClient } from "@effect/rpc";
import { ConnectRPC } from "@reintersect/backend/client";
import { Effect } from "effect";
import { API_URL } from "$lib/constants";
import { httpProtocol } from "$lib/effect/httpProtocol";

export class ConnectRPCClient extends Effect.Service<ConnectRPCClient>()(
  "@reintersect/dashboard/connect/ConnectRPCClient",
  {
    scoped: RpcClient.make(ConnectRPC),
    dependencies: [httpProtocol(`${API_URL}/rpc/connect`)],
  },
) {}
