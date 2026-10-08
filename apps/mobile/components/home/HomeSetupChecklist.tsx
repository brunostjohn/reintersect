import type { SetupItemSlug } from "@reintersect/zero";
import type { LucideIcon } from "lucide-react-native";
import type { useSetupChecklist } from "@/components/home/useSetupChecklist";
import { m } from "@reintersect/copy/messages";
import { cn, Text } from "@reintersect/ui-react-native";
import { Array } from "effect";
import { useRouter } from "expo-router";
import {
  AtSign,
  Blocks,
  Gavel,
  Mail,
  MessagesSquare,
  Plug,
  Workflow,
  X,
} from "lucide-react-native";
import { Pressable, View } from "react-native";
import { Icon } from "@/components/native/Icon";
import { ListRow } from "@/components/native/ListRow";
import { NativeContextMenu } from "@/components/native/NativeContextMenu";
import { haptics } from "@/lib/haptics";

const ITEM_ICONS: Record<SetupItemSlug, LucideIcon> = {
  plan: Plug,
  invite: Mail,
  integrations: Blocks,
  connectors: Workflow,
  "first-post": MessagesSquare,
  decision: Gavel,
  domain: AtSign,
};

interface SetupProgressProps {
  doneCount: number;
  total: number;
}

const SetupProgress = ({ doneCount, total }: SetupProgressProps) => (
  <View
    accessible
    accessibilityRole="progressbar"
    accessibilityLabel={m.sidebar_setup_progress_count({ doneCount, total })}
    accessibilityValue={{ max: total, min: 0, now: doneCount }}
    className="flex-row gap-1 px-4 pt-2 pb-2"
  >
    {Array.makeBy(total, (index) => (
      <View
        key={index}
        className={cn("h-1 flex-1 rounded-full", index < doneCount ? "bg-primary" : "bg-tertiary")}
      />
    ))}
  </View>
);

export interface HomeSetupChecklistProps {
  checklist: ReturnType<typeof useSetupChecklist>;
}

export const HomeSetupChecklist = ({ checklist }: HomeSetupChecklistProps) => {
  const router = useRouter();

  if (!checklist.visible) return null;

  return (
    <View
      testID="homeSetup"
      className="mx-4 mt-3 overflow-hidden rounded-[22px] bg-muted pb-1"
      style={{ borderCurve: "continuous" }}
    >
      <View className="flex-row items-center gap-2 pt-2 pr-1 pl-4">
        <View className="min-w-0 flex-1 flex-row flex-wrap items-baseline gap-x-2">
          <Text accessibilityRole="header" numberOfLines={1} className="shrink text-headline">
            {m.sidebar_setup_title({ workspaceName: checklist.workspaceName })}
          </Text>
          <Text className="text-muted-foreground text-subhead tabular-nums">
            {m.sidebar_setup_progress_count({
              doneCount: checklist.doneCount,
              total: checklist.total,
            })}
          </Text>
        </View>
        <Pressable
          testID="homeSetupHide"
          accessibilityRole="button"
          accessibilityLabel={m.sidebar_setup_hide()}
          onPress={() => {
            haptics.tap();
            checklist.dismiss();
          }}
          className="size-11 items-center justify-center rounded-full active:opacity-60"
        >
          <Icon icon={X} size={16} tone="secondary" />
        </Pressable>
      </View>
      <SetupProgress doneCount={checklist.doneCount} total={checklist.total} />
      {checklist.openItems.map((item) => (
        <NativeContextMenu
          key={item.id}
          title={item.label}
          items={[
            {
              label: m.sidebar_setup_skip_item({ label: item.label }),
              onPress: () => checklist.skip(item.id),
              icon: "x",
            },
          ]}
        >
          <ListRow
            testID={`homeSetupItem-${item.id}`}
            title={item.label}
            accessibilityHint={item.hint}
            leading={<Icon icon={ITEM_ICONS[item.id]} />}
            chevron
            onPress={() => router.push(item.href)}
          />
        </NativeContextMenu>
      ))}
      {checklist.notes.map((note) => (
        <Text key={note} className="px-4 pt-1 pb-2 text-footnote text-muted-foreground">
          {note}
        </Text>
      ))}
    </View>
  );
};
