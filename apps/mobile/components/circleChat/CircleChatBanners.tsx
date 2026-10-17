import { m } from "@reintersect/copy/messages";
import { Text } from "@reintersect/ui-react-native";
import { memo } from "react";
import { View } from "react-native";
import { CircleConnectionBanner } from "@/components/connect/CircleConnectionBanner";
import { Presence } from "@/components/native/Presence";
import { CHAT_TOP_EDGE_EFFECT } from "@/components/native/scrollEdge";
import { ScrollEdgeEffect } from "@/modules/scroll-edge-effect";
import { CircleReconnectBanner } from "./CircleReconnectBanner";

export const CIRCLE_CHAT_BANNER_GAP = 12;

export interface CircleChatBannersProps {
  readonly teamId: string;
  readonly permalinkMissing: boolean;
  readonly headerHeight: number;
  readonly height: number;
  readonly edgeKey: number | null;
  readonly onHeightChange: (height: number) => void;
}

const CircleChatBannersView = ({
  teamId,
  permalinkMissing,
  headerHeight,
  height,
  edgeKey,
  onHeightChange,
}: CircleChatBannersProps) => (
  <>
    {edgeKey === null || height === 0 ? null : (
      <ScrollEdgeEffect
        key={edgeKey}
        edge="top"
        effect={CHAT_TOP_EDGE_EFFECT}
        floating
        pointerEvents="none"
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          top: headerHeight,
          height: height + CIRCLE_CHAT_BANNER_GAP,
        }}
      />
    )}
    <View pointerEvents="box-none" className="absolute inset-x-0" style={{ top: headerHeight }}>
      <View
        pointerEvents="box-none"
        onLayout={(event) => onHeightChange(Math.ceil(event.nativeEvent.layout.height))}
        testID="circleChatBanners"
      >
        <CircleConnectionBanner />
        <CircleReconnectBanner teamId={teamId} />
        <Presence value={permalinkMissing ? true : null}>
          {() => (
            <Text
              testID="circleChatPermalinkMissing"
              className="px-4 pt-3 text-center text-[13px] text-muted-foreground"
            >
              {m.circle_chat_stream_permalink_missing()}
            </Text>
          )}
        </Presence>
      </View>
    </View>
  </>
);

export const CircleChatBanners = memo(CircleChatBannersView);
