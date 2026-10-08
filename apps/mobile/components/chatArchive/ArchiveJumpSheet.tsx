import type { ChatArchiveProvider } from "./types";
import { m } from "@reintersect/copy/messages";
import { useQuery } from "@reintersect/database/zero/react";
import { hslWithAlpha } from "@reintersect/ui-react-native";
import { queries } from "@reintersect/zero";
import { useEffect, useState } from "react";
import { Platform } from "react-native";
import { useResolvedScheme, useTheme } from "@/hooks/useTheme";
import { loadOptionalModule } from "@/lib/optionalNativeModule";
import { startOfLocalDay } from "./archiveGrouping";

type SwiftUIModule = typeof import("@expo/ui/swift-ui");
type SwiftUIModifiersModule = typeof import("@expo/ui/swift-ui/modifiers");

const SwiftUI =
  Platform.OS === "ios"
    ? loadOptionalModule("ExpoUI", () => ({
        modifiers: require("@expo/ui/swift-ui/modifiers") as SwiftUIModifiersModule,
        ui: require("@expo/ui/swift-ui") as SwiftUIModule,
      }))
    : null;

const SHEET_PADDING = 16;

export const ARCHIVE_JUMP_SUPPORTED = SwiftUI !== null;

export interface ArchiveJumpSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  circleSlug: string;
  provider: ChatArchiveProvider;
  sourceChannelIds: ReadonlyArray<string> | undefined;
  windowStart: number;
  windowEnd: number;
  onJump: (messageId: string) => void;
}

export const ArchiveJumpSheet = ({
  open,
  onOpenChange,
  circleSlug,
  provider,
  sourceChannelIds,
  windowStart,
  windowEnd,
  onJump,
}: ArchiveJumpSheetProps) => {
  const scheme = useResolvedScheme();
  const theme = useTheme();
  const [targetAt, setTargetAt] = useState<number | null>(null);
  const [target, targetDetails] = useQuery(
    targetAt !== null &&
      queries.chatArchive.firstAtOrAfter({
        circleSlug,
        provider,
        createdAt: targetAt,
        sourceChannelIds,
      }),
  );
  const noMessages = targetAt !== null && targetDetails.type === "complete" && !target;

  useEffect(() => {
    if (targetAt === null || targetDetails.type !== "complete" || !target) return;
    setTargetAt(null);
    onOpenChange(false);
    onJump(target.id);
  }, [target, targetAt, targetDetails.type, onJump, onOpenChange]);

  if (!SwiftUI) return null;

  const { BottomSheet, DatePicker, Group, Host, Text, VStack } = SwiftUI.ui;
  const { datePickerStyle, font, foregroundStyle, padding, presentationDragIndicator, tint } =
    SwiftUI.modifiers;

  return (
    <Host matchContents colorScheme={scheme}>
      <BottomSheet
        isPresented={open}
        onIsPresentedChange={(presented) => {
          if (!presented) setTargetAt(null);
          onOpenChange(presented);
        }}
        fitToContents
      >
        <Group modifiers={[presentationDragIndicator("visible")]}>
          <VStack spacing={8} modifiers={[padding({ all: SHEET_PADDING })]}>
            <DatePicker
              title={m.chat_archive_jump_to_date()}
              selection={new Date(targetAt ?? windowEnd)}
              range={{ start: new Date(windowStart), end: new Date(windowEnd) }}
              displayedComponents={["date"]}
              onDateChange={(date) => setTargetAt(startOfLocalDay(date.getTime()))}
              modifiers={[datePickerStyle("graphical"), tint(hslWithAlpha(theme.foreground, 1))]}
            />
            {noMessages ? (
              <Text
                modifiers={[
                  font({ textStyle: "footnote" }),
                  foregroundStyle({ type: "hierarchical", style: "secondary" }),
                ]}
              >
                {m.chat_archive_jump_no_messages()}
              </Text>
            ) : null}
          </VStack>
        </Group>
      </BottomSheet>
    </Host>
  );
};
