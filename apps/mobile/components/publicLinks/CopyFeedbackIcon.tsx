import type { IconNode } from "morphicons/react-native";
import type { IconTone } from "@/components/native/Icon";
import { MorphIcon } from "morphicons/react-native";
import { useIconColor } from "@/components/native/Icon";
import { useStatusColor } from "@/hooks/useStatusColor";
import { CHECK_GLYPH, COPY_GLYPH } from "./morphGlyphs";

export interface CopyFeedbackIconProps {
  copied: boolean;
  idle?: IconNode;
  size?: number;
  tone?: IconTone;
  color?: string;
}

export const CopyFeedbackIcon = ({
  copied,
  idle = COPY_GLYPH,
  size = 16,
  tone = "label",
  color,
}: CopyFeedbackIconProps) => {
  const success = useStatusColor("success");
  const toneColor = useIconColor(tone);

  return (
    <MorphIcon
      testID={copied ? "copyFeedbackCheck" : "copyFeedbackIdle"}
      pointerEvents="none"
      icon={copied ? CHECK_GLYPH : idle}
      size={size}
      color={color ?? (copied ? success : toneColor)}
      spring="snappy"
      reducedMotion="user"
    />
  );
};
