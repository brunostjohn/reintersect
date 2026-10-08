import type { LucideIcon } from "lucide-react-native";
import type { CircleConnectionMark } from "@/components/connect/circleConnectionMark";
import { m } from "@reintersect/copy/messages";
import { CircleDashed, CirclePause, Link2, Unplug } from "lucide-react-native";
import { View } from "react-native";
import { PeerKindGlyph } from "@/components/connect/PeerKindGlyph";
import { Icon } from "@/components/native/Icon";

const GLYPH_SIZE = 12;

const MARK_LABELS: Record<CircleConnectionMark["state"], () => string> = {
  connected: m.connect_sidebar_connected_circle,
  disconnected: m.connect_sidebar_disconnected,
  ended: m.connect_sidebar_ended,
  external: m.connect_sidebar_external_circle,
  not_connected: m.connect_sidebar_not_connected,
  paused: m.connect_sidebar_paused,
};

const MARK_ICONS: Record<Exclude<CircleConnectionMark["state"], "connected">, LucideIcon> = {
  disconnected: Unplug,
  ended: Unplug,
  external: Link2,
  not_connected: CircleDashed,
  paused: CirclePause,
};

const MarkGlyph = ({ mark }: { mark: CircleConnectionMark }) =>
  mark.state === "connected" ? (
    <PeerKindGlyph kind={mark.kind} size={GLYPH_SIZE} tone="tertiary" />
  ) : (
    <Icon icon={MARK_ICONS[mark.state]} size={GLYPH_SIZE} tone="tertiary" />
  );

export const CircleListMark = ({ mark }: { mark: CircleConnectionMark }) => (
  <View
    accessible
    accessibilityLabel={MARK_LABELS[mark.state]()}
    className="size-3 items-center justify-center"
  >
    <MarkGlyph mark={mark} />
  </View>
);
