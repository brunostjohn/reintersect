import type { ConnectorResourceProviderValue } from "@reintersect/effect/schema";
import type { LucideIcon } from "lucide-react-native";
import type { ReactNode } from "react";
import type { NativeDropdownItem } from "@/components/menus/NativeDropdown";
import { cn, Text } from "@reintersect/ui-react-native";
import {
  AtSign,
  Ellipsis,
  FileText,
  Globe,
  Link,
  Quote,
  Reply,
  Video,
  Waypoints,
} from "lucide-react-native";
import { Pressable, View } from "react-native";
import { NativeDropdown } from "@/components/menus/NativeDropdown";
import { Icon } from "@/components/native/Icon";
import { ProviderLogo } from "@/components/settings/integrations/ProviderLogo";
import { useResolvedScheme } from "@/hooks/useTheme";

const GLYPH_SIZE = 14;

export type ResourceChipKind = "cited" | "commented" | "link" | "mention" | "related";

interface ChipTone {
  icon: LucideIcon;
  surface: string;
  text: string;
  light?: string;
  dark?: string;
}

const CHIP_TONES: Record<ResourceChipKind, ChipTone> = {
  cited: {
    icon: Quote,
    surface: "bg-sky-500/15 dark:bg-sky-400/15",
    text: "text-sky-700 dark:text-sky-300",
    light: "#0369a1",
    dark: "#7dd3fc",
  },
  commented: {
    icon: Reply,
    surface: "bg-fuchsia-500/15 dark:bg-fuchsia-400/15",
    text: "text-fuchsia-700 dark:text-fuchsia-300",
    light: "#a21caf",
    dark: "#f0abfc",
  },
  link: {
    icon: Link,
    surface: "bg-emerald-500/15 dark:bg-emerald-400/15",
    text: "text-emerald-700 dark:text-emerald-300",
    light: "#047857",
    dark: "#6ee7b7",
  },
  mention: {
    icon: AtSign,
    surface: "bg-muted-foreground/15",
    text: "text-foreground",
  },
  related: {
    icon: Waypoints,
    surface: "bg-amber-500/15 dark:bg-amber-400/15",
    text: "text-amber-800 dark:text-amber-300",
    light: "#92400e",
    dark: "#fcd34d",
  },
};

export interface ResourceChipProps {
  kind: ResourceChipKind;
  label: string;
  testID?: string;
}

export const ResourceChip = ({ kind, label, testID }: ResourceChipProps) => {
  const scheme = useResolvedScheme();
  const tone = CHIP_TONES[kind];

  return (
    <View
      testID={testID}
      className={cn("shrink-0 flex-row items-center gap-1 rounded-full px-2 py-0.5", tone.surface)}
    >
      <Icon
        icon={tone.icon}
        size={12}
        tone="label"
        color={scheme === "dark" ? tone.dark : tone.light}
      />
      <Text className={cn("font-medium text-[11px] leading-4", tone.text)}>{label}</Text>
    </View>
  );
};

const ProviderGlyph = ({ provider }: { provider: ConnectorResourceProviderValue }) => {
  if (provider === "Github" || provider === "Linear" || provider === "Granola") {
    return <ProviderLogo provider={provider} size={GLYPH_SIZE} />;
  }
  if (provider === "Web") return <Icon icon={Globe} size={GLYPH_SIZE} tone="secondary" />;
  if (provider === "Reintersect") return <Icon icon={Video} size={GLYPH_SIZE} tone="secondary" />;

  return <Icon icon={FileText} size={GLYPH_SIZE} tone="secondary" />;
};

export const ResourceGlyph = ({ provider }: { provider: ConnectorResourceProviderValue }) => (
  <View className="size-4 shrink-0 items-center justify-center">
    <ProviderGlyph provider={provider} />
  </View>
);

export interface LedgerRowMenu {
  label: string;
  items: NativeDropdownItem[];
}

export interface LedgerRowProps {
  testID: string;
  label: string;
  role?: "link" | "button";
  leading: ReactNode;
  children: ReactNode;
  trailing?: ReactNode;
  menu?: LedgerRowMenu;
  onPress?: () => void;
}

export const LedgerRow = ({
  testID,
  label,
  role,
  leading,
  children,
  trailing,
  menu,
  onPress,
}: LedgerRowProps) => (
  <View
    testID={testID}
    className="min-h-11 flex-row items-center gap-2 rounded-lg border border-border px-2.5 py-2"
  >
    <Pressable
      accessibilityRole={onPress ? role : undefined}
      accessibilityLabel={label}
      disabled={!onPress}
      onPress={onPress}
      className="min-w-0 flex-1 flex-row items-center gap-2 active:opacity-60"
    >
      {leading}
      <View className="min-w-0 flex-1">{children}</View>
    </Pressable>
    {trailing}
    {menu && menu.items.length > 0 ? (
      <NativeDropdown items={menu.items}>
        <View
          accessibilityRole="button"
          accessibilityLabel={menu.label}
          className="-my-2 -mr-2.5 size-11 items-center justify-center"
        >
          <Icon icon={Ellipsis} size={16} tone="secondary" />
        </View>
      </NativeDropdown>
    ) : null}
  </View>
);
