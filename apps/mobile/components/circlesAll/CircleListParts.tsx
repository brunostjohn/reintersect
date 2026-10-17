import type { ConnectPeerIdentity } from "@reintersect/connect-svelte/connectIdentity";
import type { CircleConnectionMark } from "@/components/connect/circleConnectionMark";
import type { CirclesAllSignal } from "./types";
import { m } from "@reintersect/copy/messages";
import { Text } from "@reintersect/ui-react-native";
import { BellOff, Lock, Pin } from "lucide-react-native";
import { View } from "react-native";
import { ConnectPeerLogo } from "@/components/connect/ConnectPeerLogo";
import { RowGlyph } from "./AllListRowParts";
import { CircleConnectionGlyph } from "./CircleConnectionGlyph";
import { relativeAge } from "./relativeAge";

const PEER_LOGO_SIZE = 16;

export interface CircleListLeadingProps {
  emoji: string;
  counterpart: ConnectPeerIdentity | undefined;
}

export const CircleListLeading = ({ emoji, counterpart }: CircleListLeadingProps) => (
  <View className="size-5 items-center justify-center">
    {counterpart ? (
      <ConnectPeerLogo
        id={counterpart.id}
        organizationId={counterpart.organizationId}
        name={counterpart.displayName}
        avatarUrl={counterpart.avatarUrl}
        size={PEER_LOGO_SIZE}
      />
    ) : (
      <Text className="text-base leading-5">{emoji}</Text>
    )}
  </View>
);

export interface CircleListMarksProps {
  signal: CirclesAllSignal;
  mark: CircleConnectionMark | undefined;
  showNotJoined: boolean;
  now: number;
}

export const CircleListMarks = ({ signal, mark, showNotJoined, now }: CircleListMarksProps) => (
  <View className="flex-row items-center gap-1.5">
    {signal.pinPosition === null ? null : <RowGlyph icon={Pin} label={m.circles_all_pinned()} />}
    {signal.muted ? <RowGlyph icon={BellOff} label={m.circles_all_muted()} /> : null}
    {mark ? <CircleConnectionGlyph mark={mark} /> : null}
    {signal.team.visibility === "private" ? (
      <RowGlyph icon={Lock} label={m.common_labels_private_circle()} />
    ) : null}
    {showNotJoined ? (
      <Text className="font-medium text-[11px] text-muted-foreground">
        {m.circles_all_not_joined()}
      </Text>
    ) : null}
    {signal.lastActivityAt === null ? null : (
      <Text className="w-14 text-right text-[11px] text-muted-foreground tabular-nums">
        {relativeAge(signal.lastActivityAt, now)}
      </Text>
    )}
  </View>
);
