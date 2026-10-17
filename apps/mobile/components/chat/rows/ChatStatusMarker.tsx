/** @jsxImportSource react */
import { m } from "@reintersect/copy/messages";
import { Moon } from "lucide-react-native";
import { StyleSheet, View } from "react-native";
import { Icon } from "@/components/native/Icon";
import { StatusGlyph } from "@/components/profileCard/StatusGlyph";
import { usePresence } from "@/lib/presence/context";

const MARK_SIZE = 14;

const styles = StyleSheet.create({
  marker: {
    alignItems: "center",
    columnGap: 4,
    flexDirection: "row",
    flexShrink: 0,
    marginLeft: -4,
    rowGap: 4,
  },
});

export interface ChatStatusMarkerProps {
  memberId: string | null;
}

export const ChatStatusMarker = ({ memberId }: ChatStatusMarkerProps) => {
  const { presence, status } = usePresence(memberId);
  const dnd = presence === "dnd";

  if (status === null && !dnd) return null;

  return (
    <View style={styles.marker} testID="chatStatusMarker">
      {status === null ? null : (
        <View
          accessible
          accessibilityLabel={m.member_status_sr_label({ status: status.text ?? status.emoji })}
        >
          <StatusGlyph emoji={status.emoji} size={MARK_SIZE} />
        </View>
      )}
      {dnd ? (
        <View accessible accessibilityLabel={m.member_status_presence_dnd()}>
          <Icon icon={Moon} raster="moon" size={MARK_SIZE} tone="secondary" />
        </View>
      ) : null}
    </View>
  );
};
