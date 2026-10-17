import type { StoryboardTile } from "./storyboard";
import { formatVideoTimestamp } from "@reintersect/effect/schema/videoMoments";
import { RemoteImage, Text } from "@reintersect/ui-react-native";
import { Number as Num, Option } from "effect";
import { View } from "react-native";
import { spriteSize, storyboardTileAt } from "./storyboard";

const THUMB_WIDTH = 112;
const PREVIEW_GAP = 6;

interface StoryboardFrameProps {
  tiles: ReadonlyArray<StoryboardTile>;
  tile: StoryboardTile;
}

const StoryboardFrame = ({ tiles, tile }: StoryboardFrameProps) => {
  const scale = THUMB_WIDTH / tile.width;
  const sheet = spriteSize(tiles, tile.url);

  return (
    <View
      className="overflow-hidden rounded-md border border-foreground/15 bg-black"
      style={{ height: tile.height * scale, width: THUMB_WIDTH }}
    >
      <RemoteImage
        source={{ uri: tile.url }}
        recyclingKey={tile.url}
        contentFit="fill"
        style={{
          height: sheet.height * scale,
          left: -tile.x * scale,
          position: "absolute",
          top: -tile.y * scale,
          width: sheet.width * scale,
        }}
      />
    </View>
  );
};

export interface TrayScrubPreviewProps {
  tiles: ReadonlyArray<StoryboardTile>;
  timeMs: number;
  centreX: number;
  containerWidth: number;
  bottom: number;
}

export const TrayScrubPreview = ({
  tiles,
  timeMs,
  centreX,
  containerWidth,
  bottom,
}: TrayScrubPreviewProps) => {
  const tile = storyboardTileAt(tiles, timeMs);
  const left = Num.clamp(centreX - THUMB_WIDTH / 2, {
    minimum: 0,
    maximum: Math.max(0, containerWidth - THUMB_WIDTH),
  });

  return (
    <View
      pointerEvents="none"
      className="absolute gap-1"
      style={{ bottom: bottom + PREVIEW_GAP, left, width: THUMB_WIDTH }}
    >
      {Option.isSome(tile) ? <StoryboardFrame tiles={tiles} tile={tile.value} /> : null}
      <View className="self-center rounded-full bg-muted/90 px-2 py-0.5">
        <Text className="text-[12px] text-foreground tabular-nums">
          {formatVideoTimestamp(timeMs)}
        </Text>
      </View>
    </View>
  );
};
