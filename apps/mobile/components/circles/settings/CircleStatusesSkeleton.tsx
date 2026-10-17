import { m } from "@reintersect/copy/messages";
import { cn, Skeleton } from "@reintersect/ui-react-native";
import { View } from "react-native";

const ROWS = [
  { key: "discussing", title: "w-24", line: "w-44" },
  { key: "waiting", title: "w-16", line: "w-56" },
  { key: "agreed", title: "w-16", line: "w-52" },
  { key: "decided", title: "w-16", line: "w-40" },
  { key: "doing", title: "w-14", line: "w-52" },
  { key: "done", title: "w-12", line: "w-48" },
  { key: "quiet", title: "w-14", line: "w-36" },
];

export const CircleStatusesSkeleton = () => (
  <View
    accessible
    accessibilityLabel={m.circle_chat_settings_statuses_loading()}
    className="mx-4 mt-6 overflow-hidden rounded-xl border border-border"
  >
    {ROWS.map((row, index) => (
      <View
        key={row.key}
        className={cn(
          "flex-row items-center gap-3 px-4 py-3.5",
          index > 0 && "border-border border-t",
        )}
      >
        <View className="size-9 shrink-0 items-center justify-center">
          <Skeleton className="size-5 rounded-full" />
        </View>
        <View className="min-w-0 flex-1 gap-1.5">
          <Skeleton className={cn("h-3.5", row.title)} />
          <Skeleton className={cn("h-3", row.line)} />
        </View>
      </View>
    ))}
  </View>
);
