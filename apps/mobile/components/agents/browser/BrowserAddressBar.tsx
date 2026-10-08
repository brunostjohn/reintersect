import type { CodingPreviewRow } from "@/lib/agents/previews/types";
import { m } from "@reintersect/copy/messages";
import { PREVIEW_PATH_MAX_LENGTH } from "@reintersect/effect/previewUrls";
import { cn, Text } from "@reintersect/ui-react-native";
import { ArrowUpRight, ChevronDown, RotateCw } from "lucide-react-native";
import { useState } from "react";
import { Pressable, TextInput, View } from "react-native";
import { NativeDropdown } from "@/components/menus/NativeDropdown";
import { Icon } from "@/components/native/Icon";
import { useTheme } from "@/hooks/useTheme";
import { previewLabel } from "@/lib/agents/previews/previewAddress";
import { PreviewDot } from "./PreviewDot";

interface BrowserAddressBarProps {
  readonly previews: ReadonlyArray<CodingPreviewRow>;
  readonly preview: CodingPreviewRow | undefined;
  readonly path: string;
  readonly canOpen: boolean;
  readonly onPick: (previewId: string) => void;
  readonly onSubmit: (input: string) => void;
  readonly onReload: () => void;
  readonly onOpen: () => void;
}

interface BarButtonProps {
  readonly icon: typeof ArrowUpRight;
  readonly iconSize: number;
  readonly label: string;
  readonly enabled: boolean;
  readonly onPress: () => void;
}

const BarButton = ({ icon, iconSize, label, enabled, onPress }: BarButtonProps) => (
  <Pressable
    accessibilityRole="button"
    accessibilityLabel={label}
    accessibilityState={{ disabled: !enabled }}
    disabled={!enabled}
    hitSlop={4}
    onPress={onPress}
    className={cn(
      "size-10 items-center justify-center rounded-full active:bg-foreground/[0.06]",
      !enabled && "opacity-40",
    )}
  >
    <Icon icon={icon} size={iconSize} tone="label" />
  </Pressable>
);

export const BrowserAddressBar = ({
  previews,
  preview,
  path,
  canOpen,
  onPick,
  onSubmit,
  onReload,
  onOpen,
}: BrowserAddressBarProps) => {
  const theme = useTheme();
  const [draft, setDraft] = useState<string>();

  return (
    <View
      testID="browserAddressBar"
      className="flex-row items-center gap-2 border-border/70 border-b px-3 pt-1 pb-2"
    >
      <BarButton
        icon={RotateCw}
        iconSize={17}
        label={m.agents_panel_browser_reload()}
        enabled={canOpen}
        onPress={onReload}
      />
      <View className="h-10 min-w-0 flex-1 flex-row items-center rounded-xl bg-foreground/[0.06]">
        <NativeDropdown
          label={m.agents_panel_browser_pick_preview()}
          items={previews.map((row) => ({
            label: previewLabel(row),
            subtitle: `:${row.port}`,
            checked: row.id === preview?.id,
            onPress: () => onPick(row.id),
          }))}
        >
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={m.agents_panel_browser_pick_preview()}
            accessibilityState={{ disabled: previews.length === 0 }}
            disabled={previews.length === 0}
            className="h-10 max-w-44 flex-row items-center gap-1.5 pr-2 pl-3 active:opacity-60"
          >
            <PreviewDot row={preview} />
            <Text
              numberOfLines={1}
              className={cn(
                "shrink text-subhead",
                preview === undefined && "text-muted-foreground",
              )}
            >
              {preview === undefined
                ? m.agents_panel_browser_pick_preview()
                : previewLabel(preview)}
            </Text>
            <Icon icon={ChevronDown} size={13} tone="secondary" />
          </Pressable>
        </NativeDropdown>
        <View className="h-4 w-px bg-border" />
        <TextInput
          value={draft ?? (preview === undefined ? "" : path)}
          onChangeText={setDraft}
          onBlur={() => setDraft(undefined)}
          onSubmitEditing={({ nativeEvent }) => {
            onSubmit(nativeEvent.text);
            setDraft(undefined);
          }}
          editable={preview !== undefined}
          accessibilityLabel={m.agents_panel_browser_address_label()}
          maxLength={PREVIEW_PATH_MAX_LENGTH}
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="url"
          returnKeyType="go"
          selectTextOnFocus
          selectionColor={theme.foreground}
          className="h-10 min-w-0 flex-1 px-2.5 py-0 font-[Menlo] text-[15px] text-foreground"
        />
      </View>
      <BarButton
        icon={ArrowUpRight}
        iconSize={19}
        label={m.common_actions_open()}
        enabled={canOpen}
        onPress={onOpen}
      />
    </View>
  );
};
