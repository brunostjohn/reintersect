import type { IconName } from "@reintersect/tiptap/isomorphic/blockUi";
import { Icon } from "@/components/native/Icon";
import { AppMark } from "./AppMark";
import { BLOCK_ICONS } from "./blockIcons";
import { useBlockFrame } from "./context";

export interface BlockIconProps {
  readonly name: IconName;
  readonly size?: number;
  readonly color?: string;
}

const AppIcon = () => {
  const frame = useBlockFrame();

  return (
    <AppMark
      src={frame.attribution?.iconUrl}
      imageTransformedAt={frame.attribution?.iconTransformedAt}
      size="chip"
    />
  );
};

export const BlockIcon = ({ name, size = 14, color }: BlockIconProps) =>
  name === "app" ? (
    <AppIcon />
  ) : (
    <Icon icon={BLOCK_ICONS[name]} size={size} color={color} tone="label" />
  );
