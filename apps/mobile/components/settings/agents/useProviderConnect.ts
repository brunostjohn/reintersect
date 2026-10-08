import type { ModelProvider } from "@reintersect/database";
import type { SetupFlow } from "@reintersect/effect/schema";
import { m } from "@reintersect/copy/messages";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Effect } from "effect";
import * as Clipboard from "expo-clipboard";
import * as WebBrowser from "expo-web-browser";
import { useEffect, useRef, useState } from "react";
import { pollDeviceAuth } from "@/components/settings/agents/pollDeviceAuth";
import { eq } from "@/lib/effect/client";
import { ModelRPCClient } from "@/lib/effect/rpc";
import { haptics } from "@/lib/haptics";

const beginOauth = Effect.fnUntraced(function* (provider: ModelProvider) {
  const client = yield* ModelRPCClient;
  return yield* client.BeginOauth({ provider });
});

const pollDevice = Effect.fnUntraced(function* (provider: ModelProvider) {
  const client = yield* ModelRPCClient;
  return yield* client.PollDeviceAuth({ provider });
});

const completeOauth = Effect.fnUntraced(function* ({
  provider,
  grant,
}: {
  provider: ModelProvider;
  grant: string;
}) {
  const client = yield* ModelRPCClient;
  return yield* client.CompleteOauth({ provider, grant });
});

export const AGENT_MODELS_QUERY_KEY = ["agent-models"];

export const useProviderConnect = () => {
  const queryClient = useQueryClient();
  const [active, setActive] = useState<ModelProvider | null>(null);
  const [flow, setFlow] = useState<SetupFlow | null>(null);
  const [grant, setGrant] = useState("");
  const [failure, setFailure] = useState<string | null>(null);
  const connecting = useRef(false);
  const begin = useMutation(eq.mutationOptions({ mutationFn: beginOauth }));
  const poll = useMutation(eq.mutationOptions({ mutationFn: pollDevice }));
  const complete = useMutation(eq.mutationOptions({ mutationFn: completeOauth }));

  useEffect(() => {
    if (active === null || flow?._tag !== "Device") return;
    return pollDeviceAuth({
      expiresAt: flow.expiresAt,
      intervalSeconds: flow.intervalSeconds,
      poll: () => poll.mutateAsync(active),
      onAuthorized: () => {
        haptics.success();
        setFlow(null);
        setActive(null);
        setFailure(null);
        void queryClient.invalidateQueries({ queryKey: AGENT_MODELS_QUERY_KEY });
      },
      onExpired: () => {
        setFlow(null);
        setActive(null);
        setFailure(m.settings_agents_connect_failure_session_expired());
      },
      onFailure: () => setFailure(m.settings_agents_connect_failure_provider_unreachable()),
    });
  }, [active, flow, poll.mutateAsync, queryClient]);

  const busy = begin.isPending || complete.isPending;

  const connect = async (provider: ModelProvider) => {
    if (connecting.current || busy) return;
    connecting.current = true;
    setActive(provider);
    setFailure(null);
    setFlow(null);
    setGrant("");
    try {
      const result = await begin.mutateAsync(provider);
      setFlow(result.flow);
      if (result.flow._tag === "Paste") {
        await WebBrowser.openBrowserAsync(result.flow.authoriseUrl);
      } else {
        await Clipboard.setStringAsync(result.flow.userCode);
        await WebBrowser.openBrowserAsync(result.flow.verificationUrl);
      }
    } catch {
      setFailure(m.settings_agents_connect_failure_unknown());
    } finally {
      connecting.current = false;
    }
  };

  const submitGrant = async () => {
    if (active === null || busy || !grant.trim()) return;
    try {
      await complete.mutateAsync({ provider: active, grant: grant.trim() });
      haptics.success();
      setFlow(null);
      setActive(null);
      setGrant("");
      setFailure(null);
      void queryClient.invalidateQueries({ queryKey: AGENT_MODELS_QUERY_KEY });
    } catch {
      haptics.error();
      setFailure(m.settings_agents_connect_failure_invalid_grant());
    }
  };

  const reopen = (url: string) => {
    void WebBrowser.openBrowserAsync(url).catch(() =>
      setFailure(m.settings_agents_connect_failure_unknown()),
    );
  };

  const pasteGrant = () => {
    void Clipboard.getStringAsync().then(setGrant, () =>
      setFailure(m.settings_agents_connect_failure_unknown()),
    );
  };

  const cancel = () => {
    setFlow(null);
    setActive(null);
    setGrant("");
    setFailure(null);
  };

  return {
    active,
    busy,
    cancel,
    completing: complete.isPending,
    connect,
    failure,
    flow,
    grant,
    pasteGrant,
    reopen,
    setFailure,
    setGrant,
    submitGrant,
  };
};

export type ProviderConnect = ReturnType<typeof useProviderConnect>;
