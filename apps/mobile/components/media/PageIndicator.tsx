import { m } from "@reintersect/copy/messages";
import { Text } from "@reintersect/ui-react-native";
import { GlassSurface } from "@/components/GlassButton";

const CAPSULE_RADIUS = 999;

export interface PageIndicatorProps {
  page: number;
  total: number | undefined;
}

export const PageIndicator = ({ page, total }: PageIndicatorProps) => (
  <GlassSurface radius={CAPSULE_RADIUS} className="px-3.5 py-1.5">
    <Text accessibilityLiveRegion="polite" className="font-semibold text-footnote tabular-nums">
      {total === undefined
        ? m.mobile_file_page({ page })
        : m.ui_gallery_page_position({ current: page, total })}
    </Text>
  </GlassSurface>
);
