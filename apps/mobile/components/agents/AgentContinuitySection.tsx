import type { ContinuityRow } from "@/components/agents/starters/types";
import { m } from "@reintersect/copy/messages";
import { Text } from "@reintersect/ui-react-native";
import { useRouter } from "expo-router";
import { TriangleAlert, X } from "lucide-react-native";
import { useState } from "react";
import { Pressable, View } from "react-native";
import { AgentSuggestionHeading } from "@/components/agents/AgentSuggestionHeading";
import {
  continuityReason,
  pullRequestBadgeLabel,
} from "@/components/agents/starters/continuityReason";
import { Blobatar } from "@/components/Blobatar";
import { guardMenuPress } from "@/components/menus/menuPressGuard";
import { Icon } from "@/components/native/Icon";
import { ListRow } from "@/components/native/ListRow";
import { NativeContextMenu } from "@/components/native/NativeContextMenu";

const ContinuityTrailing = ({ row }: { row: ContinuityRow }) => {
  const badge = pullRequestBadgeLabel(row);
  const failed = row.hasError && !row.isRunning;

  if (badge === null && !failed && !row.hasUnreadReply) return null;
  return (
    <View className="flex-row items-center gap-1.5">
      {badge === null ? null : (
        <Text className="rounded-full bg-muted px-1.5 text-caption2 text-muted-foreground">
          {badge}
        </Text>
      )}
      {row.hasUnreadReply ? (
        <View className="size-2 rounded-full bg-brand-600 dark:bg-brand-300" />
      ) : null}
      {failed ? <Icon icon={TriangleAlert} size={14} tone="destructive" /> : null}
    </View>
  );
};

const reasonSubtitle = (row: ContinuityRow, now: number) => {
  const { label, mono } = continuityReason({ row, now });

  return label ?? mono ?? undefined;
};

export interface AgentContinuitySectionProps {
  rows: ReadonlyArray<ContinuityRow>;
  hasMore: boolean;
  onOpen: (row: ContinuityRow, position: number) => void;
  onDismiss: (row: ContinuityRow, position: number) => void;
}

export const AgentContinuitySection = ({
  rows,
  hasMore,
  onOpen,
  onDismiss,
}: AgentContinuitySectionProps) => {
  const router = useRouter();
  const [mountedAt] = useState(() => Date.now());

  return (
    <View testID="agentContinuitySection" className="gap-3">
      <AgentSuggestionHeading
        title={m.agents_continuity_heading()}
        trailing={
          hasMore ? (
            <Pressable
              accessibilityRole="button"
              hitSlop={8}
              onPress={() => router.navigate("/(app)/(tabs)/(agents)")}
              className="active:opacity-60"
            >
              <Text className="text-footnote text-muted-foreground">
                {m.agents_continuity_see_all()}
              </Text>
            </Pressable>
          ) : undefined
        }
      />
      <View
        className="overflow-hidden rounded-xl border border-border"
        style={{ borderCurve: "continuous" }}
      >
        {rows.map((row, position) => {
          const subtitle = reasonSubtitle(row, mountedAt);

          return (
            <NativeContextMenu
              key={row.conversationId}
              title={row.title}
              items={[
                {
                  label: m.agents_continuity_hide(),
                  icon: "eye-off",
                  onPress: () => onDismiss(row, position),
                },
              ]}
            >
              <View className="flex-row items-center pr-2">
                <View className="min-w-0 flex-1">
                  <ListRow
                    testID="agentContinuityRow"
                    title={row.title}
                    subtitle={subtitle}
                    emphasized={row.hasUnreadReply}
                    size="regular"
                    titleLines={1}
                    subtitleLines={1}
                    leading={<Blobatar id={row.conversationId} />}
                    leadingWidth={32}
                    trailing={<ContinuityTrailing row={row} />}
                    accessibilityLabel={[row.title, subtitle].filter(Boolean).join(", ")}
                    onPress={guardMenuPress(() => {
                      onOpen(row, position);
                      router.push({ pathname: "/agent/[id]", params: { id: row.conversationId } });
                    })}
                  />
                </View>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={m.agents_continuity_hide()}
                  hitSlop={6}
                  onPress={guardMenuPress(() => onDismiss(row, position))}
                  className="size-8 items-center justify-center rounded-full active:bg-accent"
                >
                  <Icon icon={X} size={16} tone="secondary" />
                </Pressable>
                {position < rows.length - 1 ? (
                  <View
                    pointerEvents="none"
                    className="absolute right-0 bottom-0 left-[60px] h-px bg-border"
                  />
                ) : null}
              </View>
            </NativeContextMenu>
          );
        })}
      </View>
    </View>
  );
};
