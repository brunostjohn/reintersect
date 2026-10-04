import { RpcClient } from "@effect/rpc";
import { ChatImportRPC } from "@reintersect/backend/client";
import { Effect } from "effect";
import { API_URL } from "$lib/constants";
import { httpProtocol } from "$lib/effect/httpProtocol";

export class ChatImportRPCClient extends Effect.Service<ChatImportRPCClient>()(
  "@reintersect/dashboard/chatImport/ChatImportRPCClient",
  {
    scoped: RpcClient.make(ChatImportRPC),
    dependencies: [httpProtocol(`${API_URL}/rpc/chat-import`)],
  },
) {}
