import type { ModelProvider } from "@reintersect/database";
import type { NativeDropdownItem } from "@/components/menus/NativeDropdown";
import { m } from "@reintersect/copy/messages";
import { cn, Text } from "@reintersect/ui-react-native";
import { ChevronRight, Plus } from "lucide-react-native";
import { View } from "react-native";
import { NativeDropdown } from "@/components/menus/NativeDropdown";
import { Icon } from "@/components/native/Icon";
import { PROVIDERS, providerName } from "@/components/settings/agents/providerAccounts";

export interface AddProviderRowProps {
  connected: ReadonlyArray<ModelProvider>;
  divided: boolean;
  disabled: boolean;
  onConnect: (provider: ModelProvider) => void;
}

export const AddProviderRow = ({
  connected,
  divided,
  disabled,
  onConnect,
}: AddProviderRowProps) => {
  const items: NativeDropdownItem[] = PROVIDERS.map((provider) => ({
    disabled,
    label: connected.includes(provider)
      ? m.settings_agents_providers_add_another({ provider: providerName(provider) })
      : providerName(provider),
    onPress: () => onConnect(provider),
  }));

  return (
    <NativeDropdown items={items}>
      <View
        testID="addProviderRow"
        accessibilityRole="button"
        accessibilityLabel={m.settings_agents_providers_add()}
        className={cn(
          "flex-row items-center gap-3.5 px-4 py-4",
          divided && "border-border border-t",
        )}
      >
        <Icon icon={Plus} size={16} tone="secondary" />
        <Text className="flex-1 font-medium text-sm">{m.settings_agents_providers_add()}</Text>
        <Icon icon={ChevronRight} size={16} tone="tertiary" />
      </View>
    </NativeDropdown>
  );
};
