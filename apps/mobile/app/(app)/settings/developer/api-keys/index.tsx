import type { ApiKeyStatus } from "@/components/settings/agents/ApiKeyRow";
import { m } from "@reintersect/copy/messages";
import { useQuery } from "@reintersect/database/zero/react";
import { getApiKeyMetadata } from "@reintersect/effect/schema";
import { Text } from "@reintersect/ui-react-native";
import { queries } from "@reintersect/zero";
import { Stack } from "expo-router";
import { usePreventRemove } from "expo-router/react-navigation";
import { Plus } from "lucide-react-native";
import { Fragment, useState } from "react";
import { View } from "react-native";
import { Icon } from "@/components/native/Icon";
import { ApiKeyCreateForm } from "@/components/settings/agents/ApiKeyCreateForm";
import { ApiKeyRow } from "@/components/settings/agents/ApiKeyRow";
import { CodeBlock } from "@/components/settings/agents/CodeBlock";
import { SettingsMessageRow } from "@/components/settings/SettingsControls";
import { SettingsItem } from "@/components/settings/SettingsItem";
import {
  SettingsCard,
  SettingsFooter,
  SettingsRowDivider,
  SettingsScaffold,
  SettingsSectionLabel,
} from "@/components/settings/SettingsScaffold";
import { useMe } from "@/hooks/useMe";
import { useTheme } from "@/hooks/useTheme";
import { auth } from "@/lib/auth";
import { calendarDate } from "@/lib/calendarTime";
import { confirmDestructive } from "@/lib/confirm";
import { showToast } from "@/lib/toast";

type Timestamp = string | number | Date | null | undefined;

const timestampOf = (value: Timestamp) => {
  if (value == null) return null;
  const timestamp = typeof value === "number" ? value : Date.parse(String(value));
  return Number.isFinite(timestamp) ? timestamp : null;
};

const dateLabel = (value: Timestamp) => {
  const timestamp = timestampOf(value);
  return timestamp === null ? m.settings_user_api_keys_never() : calendarDate(timestamp);
};

const keyStatus = (enabled: boolean | null, expiresAt: Timestamp): ApiKeyStatus => {
  if (enabled === false) return "Revoked";
  const expiry = timestampOf(expiresAt);
  if (expiry !== null && expiry <= Date.now()) return "Expired";
  return "Active";
};

const revoke = async (keyId: string) => {
  try {
    const result = await auth.apiKey.update({ keyId, enabled: false });
    showToast(
      result.error
        ? { kind: "error", title: m.settings_user_api_keys_revoke_failed_toast() }
        : { kind: "success", title: m.settings_user_api_keys_revoked_toast() },
    );
  } catch {
    showToast({ kind: "error", title: m.settings_user_api_keys_revoke_failed_toast() });
  }
};

const ApiKeyList = ({ onCreate, onRetry }: { onCreate?: () => void; onRetry: () => void }) => {
  const { me } = useMe();
  const [rows, details] = useQuery(queries.developer.apiKeys({}));
  const keys = rows.filter((row) => getApiKeyMetadata(row.metadata)?.memberId === me?.id);

  if (details.type === "unknown" && keys.length === 0) return null;
  if (details.type === "complete" && keys.length === 0 && onCreate === undefined) return null;

  return (
    <>
      <View className="h-6" />
      <SettingsCard>
        {details.type === "error" ? (
          <SettingsMessageRow
            tone="destructive"
            title={m.settings_user_api_keys_load_error_title()}
            description={m.settings_user_api_keys_load_error_description()}
            actionLabel={m.common_actions_retry()}
            onAction={onRetry}
          />
        ) : null}
        {keys.map((key, index) => {
          const name = key.name?.trim() || m.settings_user_api_keys_unnamed_key();
          return (
            <Fragment key={key.id}>
              {index > 0 ? <SettingsRowDivider inset="none" /> : null}
              <ApiKeyRow
                name={name}
                preview={`${key.start || key.prefix || ""}••••••••`}
                status={keyStatus(key.enabled, key.expiresAt)}
                readWrite={getApiKeyMetadata(key.metadata)?.access === "readWrite"}
                expires={dateLabel(key.expiresAt)}
                lastUsed={dateLabel(key.lastRequest)}
                onRevoke={() =>
                  confirmDestructive({
                    title: m.settings_user_api_keys_revoke_title(),
                    message: m.settings_user_api_keys_revoke_description({ name }),
                    confirmLabel: m.settings_user_api_keys_revoke_key(),
                    cancelLabel: m.settings_user_api_keys_keep_key(),
                    onConfirm: () => void revoke(key.id),
                  })
                }
              />
            </Fragment>
          );
        })}
        {onCreate ? (
          <>
            {keys.length > 0 ? <SettingsRowDivider inset="none" /> : null}
            <SettingsItem
              testID="createApiKeyRow"
              size="regular"
              tone="label"
              title={m.settings_user_api_keys_create_title()}
              leading={<Icon icon={Plus} size={16} tone="label" />}
              leadingWidth={20}
              separator={false}
              onPress={onCreate}
            />
          </>
        ) : null}
      </SettingsCard>
    </>
  );
};

export default function DeveloperApiKeysScreen() {
  const theme = useTheme();
  const [creating, setCreating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [secret, setSecret] = useState<string | null>(null);
  const [listAttempt, setListAttempt] = useState(0);
  usePreventRemove(saving, () => undefined);

  return (
    <SettingsScaffold
      testID="developerApiKeysScreen"
      title={m.settings_user_nav_api_keys()}
      backDisabled={saving}
    >
      {secret ? (
        <>
          <Stack.Toolbar placement="right">
            <Stack.Toolbar.Button
              variant="prominent"
              tintColor={theme.brand}
              onPress={() => setSecret(null)}
            >
              {m.common_actions_done()}
            </Stack.Toolbar.Button>
          </Stack.Toolbar>
          <SettingsSectionLabel>{m.settings_user_api_keys_save_title()}</SettingsSectionLabel>
          <SettingsCard>
            <View className="gap-3 px-4 py-4">
              <Text className="text-sm">{m.settings_user_api_keys_save_description()}</Text>
              <CodeBlock
                testID="newApiKeySecret"
                value={secret}
                copyLabel={m.settings_user_api_keys_copy_key()}
                onCopied={() =>
                  showToast({ kind: "success", title: m.settings_user_api_keys_copied_toast() })
                }
                onCopyFailed={() =>
                  showToast({ kind: "error", title: m.settings_user_api_keys_copy_failed_toast() })
                }
              />
            </View>
          </SettingsCard>
          <SettingsFooter>{m.settings_user_api_keys_secret_warning()}</SettingsFooter>
        </>
      ) : null}
      {!secret && creating ? (
        <ApiKeyCreateForm
          onPendingChange={setSaving}
          onCreated={(value) => {
            setSecret(value);
            setCreating(false);
            showToast({ kind: "success", title: m.settings_user_api_keys_created_toast() });
          }}
          onCancel={() => setCreating(false)}
        />
      ) : null}

      <ApiKeyList
        key={listAttempt}
        onCreate={secret || creating ? undefined : () => setCreating(true)}
        onRetry={() => setListAttempt((attempt) => attempt + 1)}
      />
    </SettingsScaffold>
  );
}
