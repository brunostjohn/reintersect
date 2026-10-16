import type { BlockGlyphName } from "./blockIcons";
import { View } from "react-native";
import { Icon } from "@/components/native/Icon";
import { BLOCK_GLYPHS } from "./blockIcons";

export interface BlockGlyphProps {
  readonly name: BlockGlyphName;
  readonly size?: number;
  readonly color?: string;
  readonly className?: string;
}

export const BlockGlyph = ({ name, size = 12, color, className }: BlockGlyphProps) => (
  <View
    accessibilityElementsHidden
    importantForAccessibility="no-hide-descendants"
    className={className}
  >
    <Icon icon={BLOCK_GLYPHS[name]} size={size} color={color} />
  </View>
);
