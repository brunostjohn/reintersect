import type { ConnectorToolSource } from "@reintersect/database/agentTranscript";
import { Image } from "expo-image";
import { PlugZap, Server } from "lucide-react-native";
import { useState } from "react";
import { View } from "react-native";
import { ToolkitLogo } from "@/components/brand/ToolkitLogo";
import { Icon } from "@/components/native/Icon";

const GLYPH_SCALE = 0.62;

export interface ConnectorMarkProps {
  source: ConnectorToolSource | undefined;
  toolkit?: string;
  iconUrl?: string;
  size: number;
}

const GlyphTile = ({ size, glyph }: { size: number; glyph: typeof Server }) => (
  <View
    className="items-center justify-center border border-border bg-muted/40"
    style={{ width: size, height: size, borderRadius: size / 4, borderCurve: "continuous" }}
  >
    <Icon icon={glyph} size={Math.round(size * GLYPH_SCALE)} tone="secondary" />
  </View>
);

const ConnectorIcon = ({ iconUrl, size }: { iconUrl: string; size: number }) => {
  const [failed, setFailed] = useState(false);

  if (failed) return <GlyphTile size={size} glyph={Server} />;
  return (
    <Image
      source={{ uri: iconUrl }}
      contentFit="cover"
      accessible={false}
      onError={() => setFailed(true)}
      style={{ width: size, height: size, borderRadius: size / 4 }}
    />
  );
};

export const ConnectorMark = ({ source, toolkit, iconUrl, size }: ConnectorMarkProps) => {
  if (source === "composio" && toolkit) return <ToolkitLogo slug={toolkit} size={size} />;
  if (source === "mcp" && iconUrl)
    return <ConnectorIcon key={iconUrl} iconUrl={iconUrl} size={size} />;

  return <GlyphTile size={size} glyph={source === "mcp" ? Server : PlugZap} />;
};
