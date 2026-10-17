import Svg, { Path, Rect } from "react-native-svg";

export interface GifGlyphProps {
  readonly size: number;
  readonly color: string;
}

export const GifGlyph = ({ size, color }: GifGlyphProps) => (
  <Svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    stroke={color}
    strokeWidth={2}
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <Rect width={18} height={18} x={3} y={3} rx={2} />
    <Path d="M10 8H8a2 2 0 0 0-2 2v4a2 2 0 0 0 2 2h2v-4h-1" />
    <Path d="M13 8v8" />
    <Path d="M16 16V8h2" />
    <Path d="M16 12h1.5" />
  </Svg>
);
