import type { IntegrationProviderValue } from "@reintersect/effect/schema";
import { m } from "@reintersect/copy/messages";
import { integrationProviderLabel } from "@reintersect/effect/schema";
import { useMutation } from "@tanstack/react-query";
import { Effect, Redacted } from "effect";
import * as WebBrowser from "expo-web-browser";
import { useState } from "react";
import { captureMobileEvent } from "@/lib/analytics";
import { eq } from "@/lib/effect/client";
import { IntegrationsRPCClient } from "@/lib/effect/rpc";

export type GranolaSyncOutcome = "registered" | "plan" | "scope";

const beginIntegration = Effect.fnUntraced(function* (provider: IntegrationProviderValue) {
  const client = yield* IntegrationsRPCClient;
  return yield* client.BeginWorkspaceIntegration({ provider });
});

const connectGranola = Effect.fnUntraced(function* (apiKey: string) {
  const client = yield* IntegrationsRPCClient;
  return yield* client.ConnectGranolaWorkspace({ apiKey: Redacted.make(apiKey) });
});

const registerGranolaWebhook = Effect.fnUntraced(function* () {
  const client = yield* IntegrationsRPCClient;
  return yield* client.RegisterGranolaWebhook();
});

export const granolaOutcomeLine = (outcome: GranolaSyncOutcome) => {
  if (outcome === "registered") return m.settings_workspace_granola_outcome_registered();
  if (outcome === "scope") return m.settings_workspace_granola_outcome_scope();
  return m.settings_workspace_granola_outcome_plan();
};

export const useWorkspaceIntegrationConnect = () => {
  const [key, setKey] = useState("");
  const [failure, setFailure] = useState<string | null>(null);
  const [syncOutcome, setSyncOutcome] = useState<GranolaSyncOutcome | null>(null);

  const begin = useMutation(eq.mutationOptions({ mutationFn: beginIntegration }));
  const granola = useMutation(
    eq.mutationOptions({
      mutationFn: connectGranola,
      onSuccess: () => {
        setKey("");
        setFailure(null);
        captureMobileEvent("granola_connect_step", { step: "key", outcome: "verified" });
      },
      onError: (error) => {
        const rejected =
          error._tag === "IntegrationError" && error.cause._tag === "IntegrationGrantRejectedCause";
        setFailure(
          rejected
            ? m.settings_workspace_granola_key_rejected()
            : m.settings_workspace_granola_key_failed(),
        );
        if (rejected)
          captureMobileEvent("granola_connect_step", { step: "key", outcome: "rejected" });
      },
    }),
  );
  const webhook = useMutation(
    eq.mutationOptions({
      mutationFn: registerGranolaWebhook,
      onSuccess: ({ registered, reason }) => {
        const outcome = registered ? "registered" : (reason ?? "plan");
        setSyncOutcome(outcome);
        setFailure(null);
        captureMobileEvent("granola_connect_step", { step: "sync", outcome });
      },
      onError: () => setFailure(m.settings_workspace_granola_register_failed()),
    }),
  );

  const connectFailed = (provider: IntegrationProviderValue) =>
    setFailure(
      m.settings_workspace_integrations_connect_failed({
        providerLabel: integrationProviderLabel(provider),
      }),
    );

  const connect = async (provider: IntegrationProviderValue) => {
    setFailure(null);
    try {
      const { authorizeUrl } = await begin.mutateAsync(provider);
      const browser = await WebBrowser.openAuthSessionAsync(
        authorizeUrl,
        "com.reintersect.mobile:///",
      );
      if (browser.type !== "success") connectFailed(provider);
    } catch {
      connectFailed(provider);
    }
  };

  const verifyKey = () => {
    const trimmed = key.trim();
    if (!trimmed || granola.isPending) return;
    setFailure(null);
    granola.mutate(trimmed);
  };

  return {
    connect,
    connecting: begin.isPending,
    failure,
    key,
    setKey,
    syncOutcome,
    turnOnSync: () => webhook.mutate(undefined),
    turningOnSync: webhook.isPending,
    verifyKey,
    verifying: granola.isPending,
  };
};
