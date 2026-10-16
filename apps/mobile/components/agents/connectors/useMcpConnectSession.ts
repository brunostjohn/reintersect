import type { McpConnectTarget } from "@/lib/agents/types";
import { m } from "@reintersect/copy/messages";
import { captureException } from "@sentry/react-native";
import { useMutation } from "@tanstack/react-query";
import { Effect } from "effect";
import * as WebBrowser from "expo-web-browser";
import { useState } from "react";
import { MCP_CONNECT_RETURN_URL, mcpConnectFailed } from "@/lib/agents/mcpConnect";
import { eq } from "@/lib/effect/client";
import { McpConnectorsRPCClient } from "@/lib/effect/rpc";
import { haptics } from "@/lib/haptics";
import { showToast } from "@/lib/toast";

const startConnection = Effect.fnUntraced(function* ({
  connectorId,
  requiredScope,
  turn,
}: McpConnectTarget) {
  const client = yield* McpConnectorsRPCClient;

  return yield* client.StartMcpConnection({ connectorId, scope: requiredScope, turn });
});

export const useMcpConnectSession = () => {
  const [opening, setOpening] = useState(false);
  const start = useMutation(eq.mutationOptions({ mutationFn: startConnection }));

  const open = (target: McpConnectTarget, connectorName: string) => {
    if (opening) return;
    haptics.tap();
    setOpening(true);

    const failed = () =>
      showToast({
        kind: "error",
        title: m.agents_activity_tool_search_connect_failed({ name: connectorName }),
      });

    void start
      .mutateAsync(target)
      .then(({ url }) => WebBrowser.openAuthSessionAsync(url, MCP_CONNECT_RETURN_URL))
      .then((result) => {
        if (result.type === "success" && mcpConnectFailed(result.url)) failed();
      })
      .catch((error: unknown) => {
        captureException(error);
        failed();
      })
      .finally(() => setOpening(false));
  };

  return { opening, open };
};
