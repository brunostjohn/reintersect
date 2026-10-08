import type { QueryResultType } from "@reintersect/database/zero";
import type { ConnectorHistoryDays, IntegrationProviderValue } from "@reintersect/effect/schema";
import { createId } from "@paralleldrive/cuid2";
import { m } from "@reintersect/copy/messages";
import { useZero, useQuery as useZeroQuery } from "@reintersect/database/zero/react";
import { GRANOLA_WORKSPACE_FOLDER_ID } from "@reintersect/effect/schema";
import { mutators, queries } from "@reintersect/zero";
import { useQuery } from "@tanstack/react-query";
import { InsetGroup } from "@/components/native/InsetGroup";
import { readIntegrationResources } from "@/components/settings/agents/integrationResources";
import {
  IntegrationLoadingRow,
  IntegrationNoteRow,
  IntegrationResourceRow,
  IntegrationRetryRows,
} from "@/components/settings/integrations/IntegrationResourceRow";
import {
  commentBackLabel,
  providerCircleSection,
} from "@/components/settings/integrations/integrationProviders";
import { SettingsItem } from "@/components/settings/SettingsItem";
import { eq } from "@/lib/effect/client";
import { runMutation } from "@/lib/runMutation";

type CircleLink = QueryResultType<typeof queries.integrations.circleLinks>[number];

export interface CircleIntegrationResourcesGroupProps {
  provider: IntegrationProviderValue;
  teamId: string;
  canManage: boolean;
  historyDays: ConnectorHistoryDays;
  linked: CircleLink[];
}

const importStatusLine = (
  row: { status: string; imported: number } | undefined,
  days: ConnectorHistoryDays,
) => {
  if (!row) return null;
  if (row.status === "done") return m.settings_circle_import_done({ imported: row.imported, days });
  if (row.status === "failed") return m.settings_circle_import_failed();
  if (row.status === "skipped_unpaid") return m.settings_circle_import_needs_paid_plan();
  return m.settings_circle_import_running({ imported: row.imported, days });
};

export const CircleIntegrationResourcesGroup = ({
  provider,
  teamId,
  canManage,
  historyDays,
  linked,
}: CircleIntegrationResourcesGroupProps) => {
  const z = useZero();
  const [workspaceLinks] = useZeroQuery(queries.integrations.workspaceLinks({}));
  const [imports] = useZeroQuery(queries.integrations.connectorImports({ teamId }));
  const resources = useQuery(
    eq.queryOptions({
      queryKey: ["circleIntegrationResources", provider],
      queryFn: () => readIntegrationResources(provider),
      enabled: canManage,
    }),
  );
  const rows = resources.data ?? [];

  const setLinked = (resource: { id: string; name: string }, enabled: boolean) => {
    if (enabled) {
      runMutation(
        z.mutate(
          mutators.workspaceIntegrations.linkCircle({
            id: createId(),
            provider,
            teamId,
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
        mutators.workspaceIntegrations.unlinkCircle({ provider, teamId, externalId: resource.id }),
      ),
    );
  };

  const setCommentBack = (externalId: string, commentBack: boolean) =>
    runMutation(
      z.mutate(
        mutators.workspaceIntegrations.setCommentBack({
          provider,
          externalId,
          teamId,
          commentBack,
        }),
      ),
    );

  if (!canManage) {
    return (
      <InsetGroup
        header={m.settings_circle_integration_in_this_circle()}
        footer={providerCircleSection(provider)}
      >
        {linked.length === 0 ? (
          <IntegrationNoteRow>{m.common_labels_none_linked()}</IntegrationNoteRow>
        ) : null}
        {linked.map((link, index) => (
          <SettingsItem
            key={link.id}
            title={link.externalName ?? link.externalId}
            separator={index < linked.length - 1}
          />
        ))}
      </InsetGroup>
    );
  }

  return (
    <InsetGroup
      header={m.settings_circle_integration_in_this_circle()}
      footer={providerCircleSection(provider)}
    >
      {rows.map((resource, index) => {
        const circleLink = linked.find((link) => link.externalId === resource.id);
        const inherited = (workspaceLinks ?? []).some(
          (link) =>
            link.provider === provider &&
            (link.externalId === resource.id ||
              (provider === "Granola" && link.externalId === GRANOLA_WORKSPACE_FOLDER_ID)),
        );
        const selected = Boolean(circleLink || inherited);
        const latestImport = imports?.find(
          (row) => row.provider === provider && row.externalId === resource.id,
        );
        const importLine = selected ? importStatusLine(latestImport, historyDays) : null;
        const subtitle = [inherited ? m.common_labels_linked_for_everyone() : null, importLine]
          .filter((line) => line !== null)
          .join(" · ");
        return (
          <IntegrationResourceRow
            key={resource.id}
            name={resource.name}
            subtitle={subtitle.length > 0 ? subtitle : undefined}
            linked={selected}
            disabled={inherited}
            onLinkedChange={(enabled) => setLinked(resource, enabled)}
            commentBack={
              circleLink && provider !== "Granola"
                ? {
                    label: commentBackLabel(provider),
                    value: circleLink.commentBack,
                    onChange: (value) => setCommentBack(resource.id, value),
                  }
                : undefined
            }
            separator={index < rows.length - 1 || resources.isError}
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
        <IntegrationNoteRow>
          {provider === "Granola"
            ? m.settings_workspace_granola_folders_empty()
            : m.common_feedback_no_repositories_yet()}
        </IntegrationNoteRow>
      ) : null}
    </InsetGroup>
  );
};
