import type { ReactNode } from "react";
import type { StyleProp, ViewStyle } from "react-native";
import type { FaceStackSize } from "./faceStackGeometry";
import MaskedView from "@react-native-masked-view/masked-view";
import { cn, Text } from "@reintersect/ui-react-native";
import { StyleSheet, View } from "react-native";
import Svg, { Path } from "react-native-svg";
import { coveredFacePath, FACE_STACK_STYLE, faceStackCount } from "./faceStackGeometry";

const MASK_FILL = "#000";
const STACK_CLASS = "shrink-0 flex-row items-center";

const styles = StyleSheet.create({
  stack: { alignItems: "center", flexDirection: "row", flexShrink: 0 },
});

interface FaceSlotProps {
  size: FaceStackSize;
  index: number;
  covered: boolean;
  children: ReactNode;
}

const FaceSlot = ({ size, index, covered, children }: FaceSlotProps) => {
  const { face, overlap } = FACE_STACK_STYLE[size];
  const frame = { height: face, width: face, marginLeft: index === 0 ? 0 : -overlap };

  if (!covered) {
    return (
      <View cssInterop={false} style={frame}>
        {children}
      </View>
    );
  }

  return (
    <View cssInterop={false} style={frame}>
      <MaskedView
        style={StyleSheet.absoluteFill}
        maskElement={
          <Svg width={face} height={face}>
            <Path d={coveredFacePath(size)} fill={MASK_FILL} fillRule="evenodd" />
          </Svg>
        }
      >
        {children}
      </MaskedView>
    </View>
  );
};

export interface FaceStackProps<T> {
  faces: ReadonlyArray<T>;
  keyOf: (face: T) => string;
  renderFace: (face: T, size: number) => ReactNode;
  size?: FaceStackSize;
  overflow?: number;
  className?: string;
  style?: StyleProp<ViewStyle>;
}

export const FaceStack = <T,>({
  faces,
  keyOf,
  renderFace,
  size = "xs",
  overflow = 0,
  className,
  style: frameStyle,
}: FaceStackProps<T>) => {
  const style = FACE_STACK_STYLE[size];
  const counted = overflow > 0;
  const count = faceStackCount(overflow);
  const frame =
    className === undefined
      ? { cssInterop: false, style: [styles.stack, frameStyle] }
      : { className: cn(STACK_CLASS, className), style: frameStyle };

  return (
    <View
      {...frame}
      testID="faceStack"
      importantForAccessibility="no-hide-descendants"
      accessibilityElementsHidden
    >
      {faces.map((face, index) => (
        <FaceSlot
          key={keyOf(face)}
          size={size}
          index={index}
          covered={counted || index < faces.length - 1}
        >
          {renderFace(face, style.face)}
        </FaceSlot>
      ))}
      {counted ? (
        <FaceSlot size={size} index={faces.length} covered={false}>
          <View className="size-full items-center justify-center rounded-full bg-foreground/10">
            <Text
              className="font-medium font-sans text-muted-foreground tabular-nums leading-none"
              style={{
                fontSize: count.wide ? style.wideCountFont : style.countFont,
                letterSpacing: count.wide ? -0.4 : 0,
              }}
            >
              {count.label}
            </Text>
          </View>
        </FaceSlot>
      ) : null}
    </View>
  );
};
