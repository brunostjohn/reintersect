import type { BottomTabBarProps } from "expo-router/js-tabs";
import type { LucideIcon } from "lucide-react-native";
import type { DerivedValue, SharedValue } from "react-native-reanimated";
import type { NativeIconName } from "@/lib/nativeIcons.generated";
import type { TabEntryId, TabRouteName } from "@/lib/tabBar/types";

export type TabItemVisual =
  | { readonly type: "icon"; readonly icon: LucideIcon }
  | { readonly type: "emoji"; readonly emoji: string }
  | { readonly type: "person"; readonly memberId: string }
  | { readonly type: "agent"; readonly conversationId: string };

export type TabItemTarget =
  | { readonly type: "tab"; readonly route: TabRouteName }
  | { readonly type: "link"; readonly path: string };

export interface TabBarItem {
  readonly id: TabEntryId;
  readonly label: string;
  readonly testID: string;
  readonly visual: TabItemVisual;
  readonly target: TabItemTarget;
  readonly badge?: string;
  readonly nativeIcon?: NativeIconName;
  readonly teamId?: string;
}

export type TabMenuRowModel =
  | { readonly type: "item"; readonly item: TabBarItem; readonly groupStart: boolean }
  | { readonly type: "edit" };

export interface SearchChannel {
  query: string;
  focus?: () => void;
  exit?: () => void;
}

export interface SearchMorphOrigin {
  readonly currentId: TabEntryId | undefined;
  readonly returnLit: boolean;
}

export type SearchMorphPhase = "idle" | "opening" | "searching" | "closing";

export type SearchGlassStage = "bar" | "focused" | "unfocused";

export type SearchGlassShapeId = "lead" | "search" | "cancel";

export interface SearchGlassShape {
  readonly id: SearchGlassShapeId;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export interface SearchMorphFrame {
  readonly height: number;
}

export interface SearchMorphView {
  readonly progress: SharedValue<number>;
  readonly content: DerivedValue<number>;
  readonly materialized: boolean;
  readonly parked: boolean;
  readonly dissolving: boolean;
  readonly returnLit: boolean | undefined;
  readonly bar: SearchMorphFrame;
  readonly toolbar: SearchMorphFrame;
}

export interface TabsHandle {
  readonly navigation: BottomTabBarProps["navigation"];
  readonly tabsKey: string;
  readonly focusedRoute: string | undefined;
}
