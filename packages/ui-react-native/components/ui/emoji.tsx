import type * as React from "react";
import { Text } from "#components/ui/text.tsx";

const EMOJI_LINE_HEIGHT_RATIO = 1.4;

export const BODY_EMOJI_LINE_HEIGHT = 23;

export interface EmojiTextProps extends React.ComponentProps<typeof Text> {
  size: number;
}

export const EmojiText = ({ size, style, ...props }: EmojiTextProps) => (
  <Text
    {...props}
    style={[{ fontSize: size, lineHeight: Math.ceil(size * EMOJI_LINE_HEIGHT_RATIO) }, style]}
  />
);
