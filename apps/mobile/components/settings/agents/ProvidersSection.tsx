import type { MutatorResult } from "@reintersect/database/zero";
import type { ProviderAccount } from "@/components/settings/agents/providerAccounts";
import type { AccountShareAction } from "@/components/settings/agents/types";
import { m } from "@reintersect/copy/messages";
import { useZero, useQuery as useZeroQuery } from "@reintersect/database/zero/react";
import { Text } from "@reintersect/ui-react-native";
import { mutators, queries } from "@reintersect/zero";
import { captureException } from "@sentry/react-native";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Effect, Match } from "effect";
import { useEffect, useState } from "react";
import { AddProviderRow } from "@/components/settings/agents/AddProviderRow";
import { ProviderConnectFlow } from "@/components/settings/agents/ProviderConnectFlow";
import { ProviderGroup } from "@/components/settings/agents/ProviderGroup";
import { accountShare } from "@/components/settings/agents/poolItems";
import { groupAccounts, providerName } from "@/components/settings/agents/providerAccounts";
import { SharePoolSheet } from "@/components/settings/agents/SharePoolSheet";
import { useAccountSharing } from "@/components/settings/agents/useAccountSharing";
import { useCircleAgentFlag } from "@/components/settings/agents/useCircleAgentFlag";
import {
  AGENT_MODELS_QUERY_KEY,
  useProviderConnect,
} from "@/components/settings/agents/useProviderConnect";
import { SettingsMessageRow } from "@/components/settings/SettingsControls";
import { SettingsCard } from "@/components/settings/SettingsScaffold";
import { useAgentNoun } from "@/hooks/useAgentNoun";
import { confirmDestructive } from "@/lib/confirm";
import { eq } from "@/lib/effect/client";
import { ModelRPCClient } from "@/lib/effect/rpc";
import { showToast } from "@/lib/toast";

const refreshAccountUsage = Effect.fnUntraced(function* () {
  const client = yield* ModelRPCClient;
  return yield* client.RefreshAccountUsage({});
});

const ProvidersContent = ({ onRetry }: { onRetry: () => void }) => {
  const z = useZero();
  const queryClient = useQueryClient();
  const agentNoun = useAgentNoun();
  const connection = useProviderConnect({ owner: "personal" });
  const circleAgentFlag = useCircleAgentFlag();
  const sharing = useAccountSharing(circleAgentFlag.enabled);
  const [records, details] = useZeroQuery(queries.ai.modelProviders({}));
  const [now, setNow] = useState(Date.now);
  const usageRefresh = useMutation(
    eq.mutationOptions({
      mutationKey: ["model-provider", "refresh-account-usage"],
      mutationFn: refreshAccountUsage,
    }),
  );
  const groups = groupAccounts(records, now);
  const hasAccounts = groups.length > 0;
  const ready = records.length > 0 || details.type === "complete";

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (hasAccounts && usageRefresh.isIdle) usageRefresh.mutate(undefined);
  }, [hasAccounts, usageRefresh.isIdle, usageRefresh.mutate]);

  const settleDisconnect = async ({ server }: MutatorResult) => {
    try {
      const settled = await server;
      if (settled.type === "error") throw new Error(settled.error.message);
      await queryClient.invalidateQueries({ queryKey: AGENT_MODELS_QUERY_KEY });
    } catch (error) {
      captureException(error);
      showToast({ kind: "error", title: m.settings_agents_disconnect_failed() });
    }
  };

  const disconnect = (account: ProviderAccount) => {
    const provider = providerName(account.provider);
    confirmDestructive({
      title: m.settings_agents_disconnect_title({ provider }),
      message: m.settings_agents_disconnect_description({ nounTitle: agentNoun.title, provider }),
      confirmLabel: m.common_actions_disconnect(),
      onConfirm: () =>
        void settleDisconnect(z.mutate(mutators.ai.disconnectProvider({ id: account.id }))),
    });
  };

  const shareOf = (accountId: string) =>
    accountShare({
      share: sharing.shareOf(accountId),
      workspaceName: sharing.loading ? undefined : sharing.workspaceName,
    });

  const actOnShare = (account: ProviderAccount, action: AccountShareAction) =>
    Match.value(action).pipe(
      Match.when("share", () => sharing.openShare(account.id)),
      Match.when("changeReserve", () => {
        const share = shareOf(account.id);

        if (share.kind === "shared") sharing.openReserve(account.id, share.reservePercent);
      }),
      Match.when("stopSharing", () => sharing.stopSharing(account.id)),
      Match.exhaustive,
    );

  return (
    <>
      <SettingsCard>
        {details.type === "error" && records.length === 0 ? (
          <SettingsMessageRow
            tone="destructive"
            title={m.settings_agents_providers_load_failed()}
            description={m.settings_agents_providers_load_failed_description()}
            actionLabel={m.common_actions_try_again()}
            onAction={onRetry}
          />
        ) : null}
        {groups.map((group, index) => (
          <ProviderGroup
            key={group.provider}
            provider={group.provider}
            accounts={group.accounts}
            now={now}
            divided={index > 0}
            shareOf={shareOf}
            onReconnect={(account) => void connection.connect(account.provider)}
            onDisconnect={disconnect}
            onShareAction={actOnShare}
          />
        ))}
        {ready ? (
          <AddProviderRow
            connected={groups.map((group) => group.provider)}
            divided={hasAccounts}
            disabled={connection.busy || connection.flow !== null}
            onConnect={(provider) => void connection.connect(provider)}
          />
        ) : null}
      </SettingsCard>

      <ProviderConnectFlow connection={connection} />

      {connection.failure ? (
        <Text className="mx-4 mt-3 text-destructive text-sm">{connection.failure}</Text>
      ) : null}

      <SharePoolSheet sharing={sharing} />
    </>
  );
};

export const ProvidersSection = () => {
  const [retry, setRetry] = useState(0);
  return <ProvidersContent key={retry} onRetry={() => setRetry((current) => current + 1)} />;
};
