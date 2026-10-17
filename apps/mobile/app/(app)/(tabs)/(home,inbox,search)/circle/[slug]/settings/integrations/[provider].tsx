import type { ConnectorHistoryDays } from "@reintersect/effect/schema";
import { m } from "@reintersect/copy/messages";
import { useQuery, useZero } from "@reintersect/database/zero/react";
import { clampImportWindow, integrationProviderLabel } from "@reintersect/effect/schema";
import { mutators, queries } from "@reintersect/zero";
import { useLocalSearchParams } from "expo-router";
import { useState } from "react";
import {
  CIRCLE_NOT_FOUND_MESSAGE,
  useCircleSettings,
} from "@/components/circles/settings/useCircleSettings";
import { NotFoundState } from "@/components/NotFoundState";
import { GroupedMessage } from "@/components/settings/GroupedRows";
import { CircleIntegrationResourcesGroup } from "@/components/settings/integrations/CircleIntegrationResourcesGroup";
import { CircleIntegrationStatusGroup } from "@/components/settings/integrations/CircleIntegrationStatusGroup";
import { IntegrationHistoryGroup } from "@/components/settings/integrations/IntegrationHistoryGroup";
import {
  HISTORY_OPTIONS,
  providerFromParam,
} from "@/components/settings/integrations/integrationProviders";
import { SettingsScaffold } from "@/components/settings/SettingsScaffold";
import { useMe } from "@/hooks/useMe";
import { runMutation } from "@/lib/runMutation";

export default function CircleIntegrationScreen() {
  const { slug, provider: param } = useLocalSearchParams<{ slug: string; provider: string }>();
  const provider = providerFromParam(param);
  const z = useZero();
  const { circle, notFound } = useCircleSettings(slug);
  const { isAdminOrOwner } = useMe();
  const [integrations] = useQuery(queries.integrations.workspaceIntegrations({}));
  const [links] = useQuery(circle && queries.integrations.circleLinks({ teamId: circle.id }));
  const [subscription] = useQuery(queries.orgs.subscriptions());
  const paid = subscription?.status === "active" || subscription?.status === "past_due";
  const [chosenHistoryDays, setChosenHistoryDays] = useState<ConnectorHistoryDays>(90);
  const integration = integrations?.find((item) => item.provider === provider);
  const connected = integration?.status === "Active";
  const linked = (links ?? []).filter((link) => link.provider === provider);
  const savedHistoryDays =
    linked.length > 0
      ? HISTORY_OPTIONS.find((days) => linked.every((link) => link.historyDays === days))
      : undefined;
  const historyDays = clampImportWindow({ days: savedHistoryDays ?? chosenHistoryDays, paid });

  if (!provider) {
    return (
      <SettingsScaffold title={m.common_labels_integrations()}>
        <GroupedMessage>{m.settings_agents_unavailable()}</GroupedMessage>
      </SettingsScaffold>
    );
  }

  const providerLabel = integrationProviderLabel(provider);
  const updateHistory = (days: ConnectorHistoryDays) => {
    if (!(circle && isAdminOrOwner)) return;
    setChosenHistoryDays(days);
    runMutation(
      z.mutate(
        mutators.workspaceIntegrations.setHistoryDays({
          provider,
          externalId: null,
          teamId: circle.id,
          historyDays: days,
        }),
      ),
    );
  };

  return (
    <SettingsScaffold testID={`circleIntegration-${provider}`} title={providerLabel}>
      {notFound ? <NotFoundState message={CIRCLE_NOT_FOUND_MESSAGE} /> : null}
      {circle ? (
        <CircleIntegrationStatusGroup
          provider={provider}
          connected={connected}
          lostAccess={Boolean(integration?.refreshFailedAt)}
          isAdminOrOwner={isAdminOrOwner}
        />
      ) : null}
      {circle && connected ? (
        <>
          {isAdminOrOwner ? (
            <IntegrationHistoryGroup
              provider={provider}
              paid={paid}
              selected={historyDays}
              onSelect={updateHistory}
            />
          ) : null}
          <CircleIntegrationResourcesGroup
            provider={provider}
            teamId={circle.id}
            canManage={isAdminOrOwner}
            historyDays={historyDays}
            linked={linked}
          />
        </>
      ) : null}
    </SettingsScaffold>
  );
}
