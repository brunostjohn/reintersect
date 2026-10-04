import { RpcClient } from "@effect/rpc";
import { ChatImportJoinRPC } from "@reintersect/backend/client";
import { Effect } from "effect";
import { API_URL } from "$lib/constants";
import { httpProtocol } from "$lib/effect/httpProtocol";

export class ChatImportJoinRPCClient extends Effect.Service<ChatImportJoinRPCClient>()(
  "@reintersect/dashboard/chatImport/ChatImportJoinRPCClient",
  {
    scoped: RpcClient.make(ChatImportJoinRPC),
    dependencies: [httpProtocol(`${API_URL}/rpc/chat-import-join`)],
  },
) {}
