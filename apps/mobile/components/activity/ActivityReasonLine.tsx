import type { ActivityEntry } from "./types";
import { Text } from "@reintersect/ui-react-native";
import { View } from "react-native";
import { ActivityReasonMark } from "./ActivityGlyphs";
import { namesCircleBesideTitle } from "./activityEntry";
import { reasonText } from "./activityReasons";

export const ActivityReasonLine = ({ entry }: { entry: ActivityEntry }) => (
  <View testID="activityReasonLine" className="min-h-6 min-w-0 flex-row items-center gap-1.5">
    <View className="w-4 shrink-0 items-center justify-center">
      <ActivityReasonMark entry={entry} />
    </View>
    <Text numberOfLines={1} className="min-w-0 shrink text-[13px] text-foreground/85 leading-5">
      {reasonText(entry)}
    </Text>
    {entry.circle !== null && namesCircleBesideTitle(entry) ? (
      <Text numberOfLines={1} className="shrink-0 text-[13px] text-muted-foreground leading-5">
        {`· ${entry.circle.emoji} ${entry.circle.name}`}
      </Text>
    ) : null}
  </View>
);
