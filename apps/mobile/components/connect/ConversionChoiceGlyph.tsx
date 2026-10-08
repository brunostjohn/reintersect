import type {
  ConnectChatProvider,
  ConnectConversionChoice,
} from "@reintersect/effect/schema/connect";
import type { IconTone } from "@/components/native/Icon";
import { PeerKindGlyph } from "./PeerKindGlyph";

export interface ConversionChoiceGlyphProps {
  choice: ConnectConversionChoice;
  provider: ConnectChatProvider;
  size: number;
  tone?: IconTone;
}

export const ConversionChoiceGlyph = ({
  choice,
  provider,
  size,
  tone = "label",
}: ConversionChoiceGlyphProps) => (
  <PeerKindGlyph kind={choice === "stay" ? provider : "reintersect"} size={size} tone={tone} />
);
