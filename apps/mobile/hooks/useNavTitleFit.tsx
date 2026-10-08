import { Text, useWindowDimensions } from "react-native";
import { useWordFit } from "@/hooks/useWordFit";
import { ELLIPSIS } from "@/lib/wordFit";

const NAV_TITLE_LEADING = 72;
const NAV_TITLE_TRAILING = 16;
const NAV_ACTION_WIDTH = 56;
const NAV_TITLE_SLACK = 4;

const NAV_TITLE_PROBE = {
  position: "absolute",
  top: 0,
  left: 0,
  opacity: 0,
  fontSize: 17,
  fontWeight: "600",
} as const;

export const useNavTitleFit = (title: string, trailingActions = 0) => {
  const { width: windowWidth } = useWindowDimensions();
  const width =
    windowWidth -
    NAV_TITLE_LEADING -
    NAV_TITLE_TRAILING -
    NAV_ACTION_WIDTH * trailingActions -
    NAV_TITLE_SLACK;
  const fit = useWordFit({ text: title, numberOfLines: 1, width });

  return {
    title: fit.phase.kind === "cut" ? `${title.slice(0, fit.phase.cut)}${ELLIPSIS}` : title,
    probe:
      fit.probe === undefined ? null : (
        <Text
          key={fit.probe.key}
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          pointerEvents="none"
          onTextLayout={fit.onProbeLayout}
          style={[NAV_TITLE_PROBE, { width }]}
        >
          {title.slice(0, fit.probe.end)}
          {fit.probe.end === undefined ? null : ELLIPSIS}
        </Text>
      ),
  };
};
