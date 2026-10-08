import type { ConnectorHistoryDays, IntegrationProviderValue } from "@reintersect/effect/schema";
import { createId } from "@paralleldrive/cuid2";
import { m } from "@reintersect/copy/messages";
import { useZero, useQuery as useZeroQuery } from "@reintersect/database/zero/react";
import { clampImportWindow, GRANOLA_WORKSPACE_FOLDER_ID } from "@reintersect/effect/schema";
import { mutators, queries } from "@reintersect/zero";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { InsetGroup } from "@/components/native/InsetGroup";
import { readIntegrationResources } from "@/components/settings/agents/integrationResources";
import { IntegrationHistoryGroup } from "@/components/settings/integrations/IntegrationHistoryGroup";
import {
  IntegrationLoadingRow,
  IntegrationNoteRow,
  IntegrationResourceRow,
  IntegrationRetryRows,
} from "@/components/settings/integrations/IntegrationResourceRow";
import {
  commentBackLabel,
  HISTORY_OPTIONS,
  providerEveryoneDescription,
  resourcesEmptyLine,
} from "@/components/settings/integrations/integrationProviders";
import { eq } from "@/lib/effect/client";
import { runMutation } from "@/lib/runMutation";

export interface WorkspaceIntegrationResourcesGroupProps {
  provider: IntegrationProviderValue;
  paid: boolean;
}

export const WorkspaceIntegrationResourcesGroup = ({
  provider,
  paid,
}: WorkspaceIntegrationResourcesGroupProps) => {
  const z = useZero();
  const [links] = useZeroQuery(queries.integrations.workspaceLinks({}));
  const [chosenHistoryDays, setChosenHistoryDays] = useState<ConnectorHistoryDays>(90);
  const providerLinks = (links ?? []).filter((link) => link.provider === provider);
  const savedHistoryDays =
    providerLinks.length > 0
      ? HISTORY_OPTIONS.find((days) => providerLinks.every((link) => link.historyDays === days))
      : undefined;
  const historyDays = clampImportWindow({ days: savedHistoryDays ?? chosenHistoryDays, paid });
  const resources = useQuery(
    eq.queryOptions({
      queryKey: ["workspaceIntegrationResources", provider],
      queryFn: () => readIntegrationResources(provider),
    }),
  );
  const hasTrailingRow = resources.isPending || resources.isError || resources.data?.length === 0;
  const rows = [
    ...(provider === "Granola"
      ? [{ id: GRANOLA_WORKSPACE_FOLDER_ID, name: m.settings_workspace_granola_everything_title() }]
      : []),
    ...(resources.data ?? []).filter((resource) => resource.id !== GRANOLA_WORKSPACE_FOLDER_ID),
  ];

  const selectHistory = (days: ConnectorHistoryDays) => {
    setChosenHistoryDays(days);
    runMutation(
      z.mutate(
        mutators.workspaceIntegrations.setHistoryDays({
          provider,
          externalId: null,
          teamId: null,
          historyDays: days,
        }),
      ),
    );
  };

  const setLinked = (resource: { id: string; name: string }, enabled: boolean) => {
    if (enabled) {
      runMutation(
        z.mutate(
          mutators.workspaceIntegrations.linkWorkspace({
            id: createId(),
            provider,
            externalId: resource.id,
            externalName: resource.name,
            historyDays,
          }),
        ),
      );
      return;
    }
    runMutation(
      z.mutate(
        mutators.workspaceIntegrations.unlinkWorkspace({ provider, externalId: resource.id }),
      ),
    );
  };

  const setCommentBack = (externalId: string, commentBack: boolean) =>
    runMutation(
      z.mutate(
        mutators.workspaceIntegrations.setCommentBack({
          provider,
          externalId,
          teamId: null,
          commentBack,
        }),
      ),
    );

  return (
    <>
      <IntegrationHistoryGroup
        provider={provider}
        paid={paid}
        selected={historyDays}
        onSelect={selectHistory}
      />
      <InsetGroup
        header={m.settings_workspace_integrations_everyone_title()}
        footer={providerEveryoneDescription(provider)}
      >
        {rows.map((resource, index) => {
          const link = providerLinks.find((item) => item.externalId === resource.id);
          return (
            <IntegrationResourceRow
              key={resource.id}
              name={resource.name}
              subtitle={
                resource.id === GRANOLA_WORKSPACE_FOLDER_ID
                  ? m.settings_workspace_granola_everything_description()
                  : undefined
              }
              linked={link !== undefined}
              onLinkedChange={(enabled) => setLinked(resource, enabled)}
              commentBack={
                link !== undefined && provider !== "Granola"
                  ? {
                      label: commentBackLabel(provider),
                      value: link.commentBack,
                      onChange: (value) => setCommentBack(resource.id, value),
                    }
                  : undefined
              }
              separator={index < rows.length - 1 || hasTrailingRow}
            />
          );
        })}
        {resources.isPending ? <IntegrationLoadingRow /> : null}
        {resources.isError ? (
          <IntegrationRetryRows
            message={m.settings_circle_integrations_links_load_failed()}
            retryLabel={m.common_actions_retry()}
            onRetry={() => void resources.refetch()}
          />
        ) : null}
        {resources.data?.length === 0 ? (
          <IntegrationNoteRow>{resourcesEmptyLine(provider)}</IntegrationNoteRow>
        ) : null}
      </InsetGroup>
    </>
  );
};
