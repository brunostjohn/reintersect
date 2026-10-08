import type { ReactNode } from "react";
import { m } from "@reintersect/copy/messages";
import { useQuery, useZero } from "@reintersect/database/zero/react";
import { mutators, queries } from "@reintersect/zero";
import { isUnconnectedCircle } from "@reintersect/zero/helpers";
import { Array } from "effect";
import { settleSettingMutation } from "@/components/settings/agents/circleAgentModels";
import { SettingsMessageRow, SettingsValueRow } from "@/components/settings/SettingsControls";
import {
  SettingsCard,
  SettingsFooter,
  SettingsSectionLabel,
} from "@/components/settings/SettingsScaffold";

const OFF = "off";
const PAUSED = "paused";

const section = (row: ReactNode, footer?: string) => (
  <>
    <SettingsSectionLabel>{m.settings_agents_sharing_heading()}</SettingsSectionLabel>
    <SettingsCard>{row}</SettingsCard>
    {footer ? <SettingsFooter>{footer}</SettingsFooter> : null}
  </>
);

export const WorkspaceAgentChatSharing = () => {
  const z = useZero();
  const [organization, sharingDetails] = useQuery(queries.orgs.agentChatAutoShare());
  const [allCircles, circlesDetails] = useQuery(queries.orgs.agentChatAutoShareCircles());

  if (sharingDetails.type === "error" || circlesDetails.type === "error") {
    return section(
      <SettingsMessageRow
        tone="destructive"
        title={m.settings_agents_sharing_load_failed()}
        actionLabel={m.common_actions_try_again()}
        onAction={() => {
          if (sharingDetails.type === "error") sharingDetails.retry();
          if (circlesDetails.type === "error") circlesDetails.retry();
        }}
      />,
    );
  }

  if (
    organization === undefined ||
    (allCircles.length === 0 && circlesDetails.type === "unknown")
  ) {
    return null;
  }

  const circles = Array.filter(allCircles, isUnconnectedCircle);
  const target = organization.agentChatAutoShareTeam;
  const selectedId = target && isUnconnectedCircle(target) ? target.id : null;
  const paused = organization.agentChatAutoShareTeamId !== null && selectedId === null;

  if (circles.length === 0 && !paused) {
    return section(
      <SettingsMessageRow
        title={m.settings_agents_sharing_label()}
        description={m.settings_agents_sharing_no_public_circles()}
      />,
    );
  }

  return section(
    <SettingsValueRow
      testID="agentChatSharingValue"
      label={m.settings_agents_sharing_label()}
      value={paused ? PAUSED : (selectedId ?? OFF)}
      options={[
        ...(paused ? [{ value: PAUSED, label: m.settings_agents_sharing_paused() }] : []),
        { value: OFF, label: m.settings_agents_sharing_off() },
        ...circles.map(({ id, name, emoji }) => ({ value: id, label: name, emoji })),
      ]}
      onChange={(next) => {
        if (next === PAUSED) return;
        settleSettingMutation(
          z.mutate(mutators.org.setAgentChatAutoShare({ teamId: next === OFF ? null : next })),
        );
      }}
    />,
    paused
      ? m.settings_agents_sharing_paused_description()
      : m.settings_agents_sharing_description(),
  );
};
