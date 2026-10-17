import type { PickerCell } from "./types";
import { m } from "@reintersect/copy/messages";
import { RemoteImage, Text } from "@reintersect/ui-react-native";
import { Plus } from "lucide-react-native";
import { Pressable, View } from "react-native";
import { Icon } from "@/components/native/Icon";

const CUSTOM_EMOJI_SIZE = 32;
const ADD_FACE_INSET = 10;
const IMAGE_STYLE = { height: CUSTOM_EMOJI_SIZE, width: CUSTOM_EMOJI_SIZE };

const cellLabel = (cell: PickerCell) => {
  if (cell.kind === "standard") return cell.emoji.name;
  if (cell.kind === "custom") return `:${cell.item.name}:`;

  return m.common_actions_add_emoji();
};

const cellTestId = (cell: PickerCell) => {
  if (cell.kind === "standard") return `emojiCell-${cell.emoji.id}`;
  if (cell.kind === "custom") return `emojiCell-custom-${cell.item.id}`;

  return "emojiCellAdd";
};

interface CellFaceProps {
  cell: PickerCell;
  size: number;
}

const CellFace = ({ cell, size }: CellFaceProps) => {
  if (cell.kind === "standard") {
    return (
      <Text className="text-center text-[30px] leading-[40px]">{cell.emoji.skins[0]?.native}</Text>
    );
  }

  if (cell.kind === "custom") {
    return (
      <RemoteImage
        source={{ uri: cell.item.uri }}
        recyclingKey={cell.item.id}
        contentFit="contain"
        style={IMAGE_STYLE}
      />
    );
  }

  const face = size - ADD_FACE_INSET * 2;

  return (
    <View
      className="items-center justify-center rounded-full border border-border/80 border-dashed"
      style={{ height: face, width: face }}
    >
      <Icon icon={Plus} size={16} tone="secondary" />
    </View>
  );
};

export interface EmojiCellProps {
  cell: PickerCell;
  size: number;
  onPress: (cell: PickerCell) => void;
}

export const EmojiCell = ({ cell, size, onPress }: EmojiCellProps) => (
  <Pressable
    testID={cellTestId(cell)}
    accessibilityRole="button"
    accessibilityLabel={cellLabel(cell)}
    onPress={() => onPress(cell)}
    className="items-center justify-center rounded-full active:bg-foreground/10"
    style={{ height: size, width: size }}
  >
    <CellFace cell={cell} size={size} />
  </Pressable>
);
