import type { CodingPreviewRow } from "@/lib/agents/previews/types";
import { m } from "@reintersect/copy/messages";
import { Button, Text } from "@reintersect/ui-react-native";
import { Globe } from "lucide-react-native";
import { Pressable, ScrollView, View } from "react-native";
import { Icon } from "@/components/native/Icon";
import { previewLabel } from "@/lib/agents/previews/previewAddress";
import { PreviewDot } from "./PreviewDot";

const LIST_CONTENT_STYLE = {
  flexGrow: 1,
  gap: 8,
  justifyContent: "center",
  paddingHorizontal: 16,
  paddingVertical: 24,
} as const;

interface BrowserPreviewListProps {
  readonly previews: ReadonlyArray<CodingPreviewRow>;
  readonly onPick: (previewId: string) => void;
}

export const BrowserPreviewList = ({ previews, onPick }: BrowserPreviewListProps) => (
  <ScrollView
    accessibilityLabel={m.agents_panel_browser_pick_preview()}
    contentContainerStyle={LIST_CONTENT_STYLE}
  >
    {previews.map((preview) => (
      <Pressable
        key={preview.id}
        accessibilityRole="button"
        onPress={() => onPick(preview.id)}
        className="min-h-12 flex-row items-center gap-3 rounded-2xl bg-foreground/[0.06] px-4 active:bg-foreground/[0.1]"
      >
        <PreviewDot row={preview} />
        <Text className="min-w-0 flex-1 text-body">{previewLabel(preview)}</Text>
        <Text className="font-[Menlo] text-footnote text-muted-foreground tabular-nums">
          :{preview.port}
        </Text>
      </Pressable>
    ))}
  </ScrollView>
);

interface BrowserLivePreviewProps {
  readonly preview: CodingPreviewRow;
  readonly url: string;
  readonly onOpen: () => void;
}

export const BrowserLivePreview = ({ preview, url, onOpen }: BrowserLivePreviewProps) => (
  <View testID="browserLivePreview" className="flex-1 items-center justify-center gap-3 px-8 pb-16">
    <View className="size-14 items-center justify-center rounded-2xl bg-foreground/[0.06]">
      <Icon icon={Globe} size={26} tone="secondary" />
    </View>
    <View className="items-center gap-1">
      <View className="flex-row items-center gap-2">
        <PreviewDot row={preview} />
        <Text className="font-semibold text-headline">{previewLabel(preview)}</Text>
      </View>
      <Text className="text-center font-[Menlo] text-caption1 text-muted-foreground">
        {new URL(url).host}
      </Text>
    </View>
    <Button variant="brand" size="sm" className="mt-1" onPress={onOpen}>
      <Text>{m.common_actions_open()}</Text>
    </Button>
  </View>
);
