import type { MobileEditabilityReason } from "@reintersect/tiptap/enriched";
import { m } from "@reintersect/copy/messages";
import { Button, Text } from "@reintersect/ui-react-native";
import { Array, Match, pipe } from "effect";
import * as WebBrowser from "expo-web-browser";
import { View } from "react-native";
import { buildDashboardUrl } from "@/lib/editor/editLinks";
import { showToast } from "@/lib/toast";

const describeReason = (reason: MobileEditabilityReason): string =>
  pipe(
    Match.value(reason),
    Match.when({ _tag: "inlineImage" }, () => m.mobile_editor_inline_images()),
    Match.when({ _tag: "inlineFile" }, () => m.mobile_editor_inline_files()),
    Match.when({ _tag: "horizontalRule" }, () => m.mobile_editor_blockededitsheet_divider_lines()),
    Match.when({ _tag: "nestedList" }, () => m.mobile_editor_blockededitsheet_nested_lists()),
    Match.when({ _tag: "multiBlockListItem" }, () => m.mobile_editor_multi_paragraph_items()),
    Match.when({ _tag: "blockquoteNonParagraphChild" }, () =>
      m.mobile_editor_blockededitsheet_rich_quote_blocks(),
    ),
    Match.when({ _tag: "orderedListStart" }, () =>
      m.mobile_editor_blockededitsheet_lists_with_custom_numbering(),
    ),
    Match.when({ _tag: "placeholderNode" }, () =>
      m.mobile_editor_blockededitsheet_uploads_still_in_progress(),
    ),
    Match.when({ _tag: "unsupportedHeadingLevel" }, ({ level }) =>
      m.mobile_editor_level_headings({ level }),
    ),
    Match.when({ _tag: "unknownEmoji" }, ({ name }) => m.mobile_editor_custom_emoji({ name })),
    Match.when({ _tag: "unknownNode" }, () => m.mobile_editor_web_only_content()),
    Match.when({ _tag: "unknownMark" }, () => m.mobile_editor_web_only_formatting()),
    Match.exhaustive,
  );

export interface BlockedEditSheetProps {
  readonly reasons: readonly MobileEditabilityReason[];
  readonly webPath: string;
  readonly onDismiss: () => void;
}

export const BlockedEditSheet = ({ reasons, webPath, onDismiss }: BlockedEditSheetProps) => (
  <View testID="blockedEditSheet" className="gap-4">
    <Text className="text-body text-muted-foreground">
      {m.mobile_editor_blockededitsheet_this_contains_formatting_the_mobile()}
    </Text>
    <View className="gap-1.5">
      {Array.dedupe(Array.map(reasons, describeReason)).map((description) => (
        <View key={description} className="flex-row items-center gap-2">
          <View className="size-1.5 rounded-full bg-muted-foreground" />
          <Text className="text-muted-foreground text-subhead">{description}</Text>
        </View>
      ))}
    </View>
    <Button
      testID="blockedEditOpenWeb"
      accessibilityLabel={m.mobile_editor_blockededitsheet_edit_on_the_web()}
      onPress={() =>
        void WebBrowser.openBrowserAsync(buildDashboardUrl(webPath))
          .then(onDismiss)
          .catch(() => {
            showToast({
              title: m.mobile_editor_web_open_failed(),
              detail: m.common_feedback_please_try_again(),
              kind: "error",
            });
          })
      }
    >
      <Text>{m.mobile_editor_blockededitsheet_edit_on_web()}</Text>
    </Button>
  </View>
);
