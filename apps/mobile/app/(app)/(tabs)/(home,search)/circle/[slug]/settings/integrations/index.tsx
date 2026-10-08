import { m } from "@reintersect/copy/messages";
import { useQuery } from "@reintersect/database/zero/react";
import { integrationProviderLabel } from "@reintersect/effect/schema";
import { queries } from "@reintersect/zero";
import { useLocalSearchParams, useRouter } from "expo-router";
import { BrandLogo, INTEGRATION_BRANDS } from "@/components/brand/BrandLogo";
import {
  CIRCLE_NOT_FOUND_MESSAGE,
  useCircleSettings,
} from "@/components/circles/settings/useCircleSettings";
import { NotFoundState } from "@/components/NotFoundState";
import { InsetGroup } from "@/components/native/InsetGroup";
import {
  INTEGRATION_PROVIDERS,
  providerParam,
} from "@/components/settings/integrations/integrationProviders";
import { SettingsItem } from "@/components/settings/SettingsItem";
import { SettingsScaffold } from "@/components/settings/SettingsScaffold";
import { useMe } from "@/hooks/useMe";

interface ConnectionDetailOptions {
  connected: boolean;
  lostAccess: boolean;
  count: number;
}

const connectionDetail = ({ connected, lostAccess, count }: ConnectionDetailOptions) => {
  if (!connected) return m.settings_circle_integration_not_connected();
  if (lostAccess) return m.settings_circle_integration_lost_access();
  if (count === 0) return m.common_labels_none_linked();
  return m.common_counts_linked({ count });
};

export default function CircleIntegrationsScreen() {
  const { slug } = useLocalSearchParams<{ slug: string }>();
  const router = useRouter();
  const { circle, notFound } = useCircleSettings(slug);
  const { isAdminOrOwner } = useMe();
  const [integrations] = useQuery(queries.integrations.workspaceIntegrations({}));
  const [links] = useQuery(circle && queries.integrations.circleLinks({ teamId: circle.id }));

  return (
    <SettingsScaffold testID="circleIntegrationsScreen" title={m.common_labels_integrations()}>
      {notFound ? <NotFoundState message={CIRCLE_NOT_FOUND_MESSAGE} /> : null}
      {circle ? (
        <InsetGroup>
          {INTEGRATION_PROVIDERS.map((provider, index) => {
            const row = integrations?.find((item) => item.provider === provider);
            const count = (links ?? []).filter((link) => link.provider === provider).length;
            return (
              <SettingsItem
                key={provider}
                testID={`circleIntegrationRow-${providerParam(provider)}`}
                title={integrationProviderLabel(provider)}
                subtitle={connectionDetail({
                  connected: row?.status === "Active",
                  lostAccess: Boolean(row?.refreshFailedAt),
                  count,
                })}
                leading={<BrandLogo name={INTEGRATION_BRANDS[provider]} />}
                size="regular"
                chevron
                separator={index < INTEGRATION_PROVIDERS.length - 1}
                onPress={() =>
                  router.push({
                    pathname: "/circle/[slug]/settings/integrations/[provider]",
                    params: { slug, provider: providerParam(provider) },
                  })
                }
              />
            );
          })}
        </InsetGroup>
      ) : null}
      {circle && isAdminOrOwner ? (
        <InsetGroup>
          <SettingsItem
            title={m.settings_circle_integrations_workspace_link()}
            chevron
            separator={false}
            onPress={() => router.push("/settings/integrations")}
          />
        </InsetGroup>
      ) : null}
    </SettingsScaffold>
  );
}
