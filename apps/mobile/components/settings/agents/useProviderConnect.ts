import type { ModelConnectOwner } from "@reintersect/backend/client";
import type { ModelProvider } from "@reintersect/database";
import type { SetupFlow } from "@reintersect/effect/schema";
import { m } from "@reintersect/copy/messages";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Effect } from "effect";
import * as Clipboard from "expo-clipboard";
import * as WebBrowser from "expo-web-browser";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { toConnectFailure } from "@/components/settings/agents/connectFailure";
import { pollDeviceAuth } from "@/components/settings/agents/pollDeviceAuth";
import { eq } from "@/lib/effect/client";
import { ModelRPCClient } from "@/lib/effect/rpc";
import { haptics } from "@/lib/haptics";

interface ConnectTarget {
  readonly provider: ModelProvider;
  readonly owner: ModelConnectOwner;
}

interface GrantSubmission extends ConnectTarget {
  readonly grant: string;
}

const beginOauth = Effect.fnUntraced(function* ({ provider, owner }: ConnectTarget) {
  const client = yield* ModelRPCClient;

  return yield* client.BeginOauth({ provider, owner });
});

const pollDevice = Effect.fnUntraced(function* ({ provider, owner }: ConnectTarget) {
  const client = yield* ModelRPCClient;

  return yield* client.PollDeviceAuth({ provider, owner });
});

const completeOauth = Effect.fnUntraced(function* ({ provider, grant, owner }: GrantSubmission) {
  const client = yield* ModelRPCClient;

  return yield* client.CompleteOauth({ provider, grant, owner });
});

export const AGENT_MODELS_QUERY_KEY = ["agent-models"];

export interface ProviderConnectOptions {
  readonly owner: ModelConnectOwner;
}

export const useProviderConnect = ({ owner }: ProviderConnectOptions) => {
  const queryClient = useQueryClient();
  const [active, setActive] = useState<ModelProvider | null>(null);
  const [flow, setFlow] = useState<SetupFlow | null>(null);
  const [grant, setGrant] = useState("");
  const [failure, setFailure] = useState<string | null>(null);
  const connecting = useRef(false);
  const begin = useMutation(eq.mutationOptions({ mutationFn: beginOauth }));
  const poll = useMutation(eq.mutationOptions({ mutationFn: pollDevice }));
  const complete = useMutation(eq.mutationOptions({ mutationFn: completeOauth }));

  const reset = () => {
    setFlow(null);
    setActive(null);
    setGrant("");
  };

  const finish = () => {
    haptics.success();
    reset();
    setFailure(null);
    if (owner === "personal") {
      void queryClient.invalidateQueries({ queryKey: AGENT_MODELS_QUERY_KEY });
    }
  };

  const fail = (error: unknown, fallback: string) => {
    const outcome = toConnectFailure(error, fallback);

    if (outcome.terminal) reset();
    setFailure(outcome.message);
  };

  const authorized = useEffectEvent(finish);

  const expired = useEffectEvent(() => {
    reset();
    setFailure(m.settings_agents_connect_failure_session_expired());
  });

  const pollFailed = useEffectEvent((error: unknown) =>
    fail(error, m.settings_agents_connect_failure_provider_unreachable()),
  );

  useEffect(() => {
    if (active === null || flow?._tag !== "Device") return;
    return pollDeviceAuth({
      expiresAt: flow.expiresAt,
      intervalSeconds: flow.intervalSeconds,
      poll: () => poll.mutateAsync({ provider: active, owner }),
      onAuthorized: authorized,
      onExpired: expired,
      onFailure: pollFailed,
    });
  }, [active, flow, owner, poll.mutateAsync]);

  const busy = begin.isPending || complete.isPending;

  const connect = async (provider: ModelProvider) => {
    if (connecting.current || busy) return;
    connecting.current = true;
    setActive(provider);
    setFailure(null);
    setFlow(null);
    setGrant("");
    try {
      const result = await begin.mutateAsync({ provider, owner });
      setFlow(result.flow);
      if (result.flow._tag === "Paste") {
        await WebBrowser.openBrowserAsync(result.flow.authoriseUrl);
      } else {
        await Clipboard.setStringAsync(result.flow.userCode);
        await WebBrowser.openBrowserAsync(result.flow.verificationUrl);
      }
    } catch (error) {
      fail(error, m.settings_agents_connect_failure_unknown());
    } finally {
      connecting.current = false;
    }
  };

  const submitGrant = async () => {
    if (active === null || busy || !grant.trim()) return;
    try {
      await complete.mutateAsync({ provider: active, grant: grant.trim(), owner });
      finish();
    } catch (error) {
      haptics.error();
      fail(error, m.settings_agents_connect_failure_invalid_grant());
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
    reset();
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
    owner,
    pasteGrant,
    reopen,
    setFailure,
    setGrant,
    submitGrant,
  };
};

export type ProviderConnect = ReturnType<typeof useProviderConnect>;
