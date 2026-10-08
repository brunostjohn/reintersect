import type { ConnectPeerIdentity } from "@reintersect/connect-svelte/connectIdentity";
import type { IconTone } from "@/components/native/Icon";
import { BrandLogo } from "@/components/brand/BrandLogo";
import { ReintersectGlyph } from "@/components/content/ReintersectGlyph";
import { useIconColor } from "@/components/native/Icon";

const GLYPH_SIZE = 12;

export interface PeerKindGlyphProps {
  kind: ConnectPeerIdentity["kind"];
  size?: number;
  tone?: IconTone;
}

export const PeerKindGlyph = ({
  kind,
  size = GLYPH_SIZE,
  tone = "secondary",
}: PeerKindGlyphProps) => {
  const color = useIconColor(tone);

  if (kind === "reintersect") return <ReintersectGlyph size={size} color={color} />;

  return <BrandLogo name={kind} size={size} tone={tone} />;
};
