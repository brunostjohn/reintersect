import type { PresentationDetent } from "@expo/ui/swift-ui/modifiers";
import type { ReactNode, RefObject } from "react";
import type { LayoutChangeEvent } from "react-native";
import { cn } from "@reintersect/ui-react-native";
import { useImperativeHandle, useState } from "react";
import { Modal, Platform, Pressable, StyleSheet, useWindowDimensions, View } from "react-native";
import {
  initialWindowMetrics,
  SafeAreaInsetsContext,
  useSafeAreaInsets,
} from "react-native-safe-area-context";
import { loadOptionalModule } from "@/lib/optionalNativeModule";

type SwiftUIModule = typeof import("@expo/ui/swift-ui");
type SwiftUIModifiersModule = typeof import("@expo/ui/swift-ui/modifiers");

const SwiftUI =
  Platform.OS === "ios"
    ? loadOptionalModule("ExpoUI", () => ({
        modifiers: require("@expo/ui/swift-ui/modifiers") as SwiftUIModifiersModule,
        ui: require("@expo/ui/swift-ui") as SwiftUIModule,
      }))
    : null;

export type GlassSheetDetent = "fit" | "medium" | "large";

export interface GlassSheetHandle {
  present: () => void;
  dismiss: () => void;
}

export interface GlassSheetProps {
  open: boolean;
  onClose: () => void;
  onDismiss?: () => void;
  detents?: readonly GlassSheetDetent[];
  fullBleed?: boolean;
  underGrabber?: boolean;
  children: ReactNode;
  testID?: string;
}

interface GlassSheetBodyProps {
  fit: boolean;
  topClearance: number;
  onFitHeight: (height: number) => void;
  children: ReactNode;
  testID?: string;
}

export const GLASS_SHEET_GRABBER_CLEARANCE = 20;

export const FIT_MAX_SHARE = 0.85;
const FIT_FALLBACK: PresentationDetent = "medium";
const DEFAULT_DETENTS: readonly GlassSheetDetent[] = ["fit"];
const NO_INSETS = { bottom: 0, left: 0, right: 0, top: 0 };
const FULL_BLEED_INSETS = { ...NO_INSETS, bottom: initialWindowMetrics?.insets.bottom ?? 0 };
const fitHeights = new Map<string, number>();

const styles = StyleSheet.create({
  fill: { flex: 1 },
  fit: { flexShrink: 0 },
  host: { position: "absolute" },
  pinned: { bottom: 0, left: 0, position: "absolute", right: 0, top: 0 },
});

const GlassSheetBody = ({
  fit,
  topClearance,
  onFitHeight,
  children,
  testID,
}: GlassSheetBodyProps) => {
  const { height } = useWindowDimensions();

  if (!fit) {
    return (
      <View testID={testID} style={[styles.pinned, { paddingTop: topClearance }]}>
        {children}
      </View>
    );
  }

  return (
    <View style={styles.fill}>
      <View
        testID={testID}
        style={[styles.fit, { maxHeight: height * FIT_MAX_SHARE, paddingTop: topClearance }]}
        onLayout={(event: LayoutChangeEvent) => onFitHeight(event.nativeEvent.layout.height)}
      >
        {children}
      </View>
    </View>
  );
};

const FallbackSheet = ({
  open,
  onClose,
  onDismiss,
  detents,
  fullBleed = false,
  underGrabber = false,
  children,
  testID,
}: GlassSheetProps) => {
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const fills = !(detents ?? DEFAULT_DETENTS).includes("fit");

  return (
    <Modal
      visible={open}
      transparent
      animationType="slide"
      onRequestClose={onClose}
      onDismiss={onDismiss}
    >
      <View className="flex-1 justify-end">
        <Pressable className="absolute inset-0 bg-black/30" onPress={onClose} />
        <View
          testID={testID}
          className={cn("rounded-t-3xl bg-elevated", underGrabber && "overflow-hidden")}
          style={{
            height: fills ? height * FIT_MAX_SHARE : undefined,
            maxHeight: height * FIT_MAX_SHARE,
            paddingBottom: fullBleed ? 0 : insets.bottom,
            paddingTop: underGrabber ? 0 : GLASS_SHEET_GRABBER_CLEARANCE,
          }}
        >
          {children}
          <View className="absolute top-2 h-[5px] w-9 self-center rounded-full bg-muted-foreground/40" />
        </View>
      </View>
    </Modal>
  );
};

export const GlassSheet = (props: GlassSheetProps) => {
  const {
    open,
    onClose,
    onDismiss,
    detents = DEFAULT_DETENTS,
    fullBleed = false,
    underGrabber = false,
    children,
    testID,
  } = props;
  const [mounted, setMounted] = useState(open);
  const [fitHeight, setFitHeight] = useState(() =>
    testID === undefined ? null : (fitHeights.get(testID) ?? null),
  );
  if (open && !mounted) setMounted(true);

  if (!SwiftUI) return <FallbackSheet {...props} />;
  if (!mounted) return null;

  const { BottomSheet, Group, Host, RNHostView } = SwiftUI.ui;
  const { ignoreSafeArea, presentationDetents, presentationDragIndicator } = SwiftUI.modifiers;
  const fit = detents.includes("fit");
  const nativeDetents = detents.map((detent): PresentationDetent => {
    if (detent !== "fit") return detent;
    return fitHeight === null ? FIT_FALLBACK : { height: fitHeight };
  });

  const recordFitHeight = (height: number) => {
    const rounded = Math.ceil(height);
    if (rounded <= 0 || rounded === fitHeight) return;

    if (testID !== undefined) fitHeights.set(testID, rounded);
    setFitHeight(rounded);
  };

  return (
    <Host matchContents style={styles.host}>
      <BottomSheet
        isPresented={open}
        onIsPresentedChange={(presented) => {
          if (!presented) onClose();
        }}
        onDismiss={() => {
          setMounted(false);
          onDismiss?.();
        }}
      >
        <Group
          modifiers={[
            presentationDetents(nativeDetents),
            presentationDragIndicator("visible"),
            ...(fullBleed ? [ignoreSafeArea({ edges: "bottom", regions: "container" })] : []),
          ]}
        >
          <RNHostView>
            <SafeAreaInsetsContext.Provider value={fullBleed ? FULL_BLEED_INSETS : NO_INSETS}>
              <GlassSheetBody
                fit={fit}
                topClearance={underGrabber ? 0 : GLASS_SHEET_GRABBER_CLEARANCE}
                onFitHeight={recordFitHeight}
                testID={testID}
              >
                {children}
              </GlassSheetBody>
            </SafeAreaInsetsContext.Provider>
          </RNHostView>
        </Group>
      </BottomSheet>
    </Host>
  );
};

export const useGlassSheetHandle = (ref: RefObject<GlassSheetHandle | null>) => {
  const [open, setOpen] = useState(false);

  useImperativeHandle(
    ref,
    () => ({ dismiss: () => setOpen(false), present: () => setOpen(true) }),
    [],
  );

  return { close: () => setOpen(false), open };
};
