import type { NamedPeopleSignal } from "./types";
import { m } from "@reintersect/copy/messages";
import { Text } from "@reintersect/ui-react-native";
import { BellOff, Pin } from "lucide-react-native";
import { View } from "react-native";
import { RowGlyph } from "@/components/circlesAll/AllListRowParts";
import { relativeAge } from "@/components/circlesAll/relativeAge";

export interface PersonListMarksProps {
  signal: NamedPeopleSignal;
  now: number;
}

export const PersonListMarks = ({ signal, now }: PersonListMarksProps) => (
  <View className="flex-row items-center gap-1.5">
    {signal.pinPosition === null ? null : <RowGlyph icon={Pin} label={m.people_pinned()} />}
    {signal.muted ? <RowGlyph icon={BellOff} label={m.people_all_muted()} /> : null}
    {signal.lastMessage === null ? (
      <Text className="font-medium text-[11px] text-muted-foreground">
        {m.people_all_never_talked()}
      </Text>
    ) : (
      <Text className="w-14 text-right text-[11px] text-muted-foreground tabular-nums">
        {relativeAge(signal.lastMessage.message.createdAt, now)}
      </Text>
    )}
  </View>
);
