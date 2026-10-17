import { m } from "@reintersect/copy/messages";
import { Stack, useRouter } from "expo-router";
import { useState } from "react";
import { ApiKeysList } from "@/components/settings/apiKeys/ApiKeysList";
import { useScrollEdgeTitle } from "@/hooks/useScrollEdgeTitle";
import { NATIVE_ICONS } from "@/lib/nativeIcons.generated";

export default function DeveloperApiKeysScreen() {
  const router = useRouter();
  const titleOptions = useScrollEdgeTitle(m.settings_user_nav_api_keys(), true);
  const [listAttempt, setListAttempt] = useState(0);

  return (
    <>
      <Stack.Screen options={{ headerLargeTitle: false, ...titleOptions }} />
      <Stack.Toolbar placement="right">
        <Stack.Toolbar.Button
          icon={NATIVE_ICONS.plus}
          iconRenderingMode="template"
          accessibilityLabel={m.settings_user_api_keys_create_title()}
          onPress={() => router.push("/settings/developer/api-keys/new")}
        />
      </Stack.Toolbar>
      <ApiKeysList key={listAttempt} onRetry={() => setListAttempt((attempt) => attempt + 1)} />
    </>
  );
}
