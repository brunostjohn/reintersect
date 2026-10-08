import { m } from "@reintersect/copy/messages";
import { cn, Text } from "@reintersect/ui-react-native";
import { Alert, View } from "react-native";
import { InsetGroup } from "@/components/native/InsetGroup";
import { GroupedSwitchRow, GroupedTextField } from "@/components/settings/GroupedRows";
import { SettingsItem } from "@/components/settings/SettingsItem";
import { useWorkspaceDomain } from "@/components/settings/useWorkspaceDomain";
import { claimedDomainLine } from "@/components/settings/workspaceDomainCopy";

interface WorkspaceDomainProps {
  orgId: string | undefined;
  workspaceName: string;
  claimedDomain: string | null | undefined;
  autoJoinEnabled: boolean;
  role: string | undefined;
  ready: boolean;
}

const DomainNote = ({ children, tone }: { children: string; tone: "secondary" | "error" }) => (
  <Text
    className={cn(
      "mx-4 mt-2 text-sm",
      tone === "error" ? "text-destructive" : "text-muted-foreground",
    )}
  >
    {children}
  </Text>
);

const CellText = ({ children }: { children: string }) => (
  <View className="px-4 py-3.5">
    <Text className="text-[13px] text-muted-foreground leading-[18px]">{children}</Text>
  </View>
);

type DomainState = ReturnType<typeof useWorkspaceDomain>;

interface ClaimedDomainRowsProps {
  domain: DomainState;
  claimedDomain: string;
  autoJoinEnabled: boolean;
  workspaceName: string;
}

const ClaimedDomainRows = ({
  domain,
  claimedDomain,
  autoJoinEnabled,
  workspaceName,
}: ClaimedDomainRowsProps) => {
  const confirmRelease = () =>
    Alert.alert(
      m.settings_workspace_domain_release_confirm_title({ domain: claimedDomain }),
      m.settings_workspace_domain_release_confirm_body({
        domain: claimedDomain,
        workspace: workspaceName,
      }),
      [
        { style: "cancel", text: m.settings_workspace_domain_keep() },
        {
          onPress: domain.release,
          style: "destructive",
          text: m.settings_workspace_domain_release(),
        },
      ],
    );

  return (
    <>
      <SettingsItem
        title={`@${claimedDomain}`}
        subtitle={claimedDomainLine(claimedDomain, autoJoinEnabled)}
        separator
      />
      <GroupedSwitchRow
        label={m.settings_workspace_domain_auto_join_label({ domain: claimedDomain })}
        value={autoJoinEnabled}
        disabled={domain.toggleLocked}
        onValueChange={domain.toggleAutoJoin}
        separator
      />
      <SettingsItem
        title={m.settings_workspace_domain_release_domain()}
        tone="destructive"
        separator={false}
        onPress={domain.releaseLocked ? undefined : confirmRelease}
      />
    </>
  );
};

const ClaimDomainRows = ({ domain }: { domain: DomainState }) => (
  <>
    <GroupedTextField
      value={domain.input}
      onChangeText={domain.setInput}
      accessibilityLabel={m.settings_workspace_domain_field_label()}
      placeholder={m.settings_workspace_domain_field_label()}
      leading={<Text className="font-sans text-[16px] text-muted-foreground">@</Text>}
      autoCapitalize="none"
      autoCorrect={false}
      keyboardType="url"
      editable={!domain.claimLocked}
      separator
    />
    <GroupedSwitchRow
      label={m.settings_workspace_domain_auto_join_label({ domain: domain.typedDomain })}
      value={domain.autoJoin && !domain.unclaimable}
      disabled={domain.claimLocked || domain.unclaimable}
      onValueChange={domain.setAutoJoin}
      separator
    />
    {domain.previewFailed ? (
      <SettingsItem
        title={m.common_actions_try_again()}
        subtitle={m.settings_workspace_domain_preview_failed()}
        tone="label"
        separator
        onPress={domain.retryPreview}
      />
    ) : null}
    <SettingsItem
      title={m.settings_workspace_domain_claim()}
      tone={domain.canClaim ? "label" : "secondary"}
      separator={false}
      onPress={domain.canClaim ? domain.claim : undefined}
    />
  </>
);

interface DomainRowsProps {
  domain: DomainState;
  isOwner: boolean;
  claimedDomain: string | null | undefined;
  autoJoinEnabled: boolean;
  workspaceName: string;
}

const DomainRows = ({
  domain,
  isOwner,
  claimedDomain,
  autoJoinEnabled,
  workspaceName,
}: DomainRowsProps) => {
  if (!isOwner)
    return (
      <CellText>
        {claimedDomain
          ? claimedDomainLine(claimedDomain, autoJoinEnabled)
          : m.settings_workspace_domain_admin_no_domain()}
      </CellText>
    );
  if (claimedDomain)
    return (
      <ClaimedDomainRows
        domain={domain}
        claimedDomain={claimedDomain}
        autoJoinEnabled={autoJoinEnabled}
        workspaceName={workspaceName}
      />
    );
  return <ClaimDomainRows domain={domain} />;
};

export const WorkspaceDomain = ({
  orgId,
  workspaceName,
  claimedDomain,
  autoJoinEnabled,
  role,
  ready,
}: WorkspaceDomainProps) => {
  const isOwner = role === "owner";
  const domain = useWorkspaceDomain({ claimedDomain, isOwner, orgId });

  if (!ready || (role !== "admin" && role !== "owner")) return null;

  return (
    <>
      <InsetGroup header={m.settings_workspace_domain_heading()}>
        <DomainRows
          domain={domain}
          isOwner={isOwner}
          claimedDomain={claimedDomain}
          autoJoinEnabled={autoJoinEnabled}
          workspaceName={workspaceName}
        />
      </InsetGroup>
      {domain.failure ? <DomainNote tone="error">{domain.failure}</DomainNote> : null}
      {domain.previewReason && !claimedDomain ? (
        <DomainNote tone="secondary">{domain.previewReason}</DomainNote>
      ) : null}
      <DomainNote tone="secondary">
        {m.settings_workspace_domain_description({ workspace: workspaceName })}
      </DomainNote>
    </>
  );
};
