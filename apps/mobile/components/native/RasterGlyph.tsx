/** @jsxImportSource react */
import type { LucideIcon } from "lucide-react-native";
import type { NativeIconName } from "@/lib/nativeIcons.generated";
import { Image } from "expo-image";
import { useEffect } from "react";
import { rasterIcons } from "./rasterIcons";

export interface RasterGlyphProps {
  name: NativeIconName;
  glyph: LucideIcon;
  size: number;
  color: string;
}

export const RasterGlyph = ({ name, glyph: Glyph, size, color }: RasterGlyphProps) => {
  const image = rasterIcons.get({ color, name, size });

  useEffect(() => {
    rasterIcons.warm({ color, name, size });
  }, [color, name, size]);

  if (image === undefined) return <Glyph size={size} color={color} strokeWidth={2} />;

  return <Image source={image} style={{ height: size, width: size }} />;
};
