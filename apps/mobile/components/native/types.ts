import type { ReactNode } from "react";
import type { NativeIconName } from "@/lib/nativeIcons.generated";

export type NativeSheetActionVariant = "plain" | "prominent";

export interface NativeSheetAction {
  label: string;
  accessibilityLabel?: string;
  onPress: () => void;
  disabled?: boolean;
  icon?: NativeIconName;
  variant?: NativeSheetActionVariant;
  testID?: string;
}

export interface NativeSheetSearch {
  placeholder: string;
  onChangeText: (text: string) => void;
}

export type NativeSheetSurface = "grouped" | "plain";

export const sheetActionVariant = (action: NativeSheetAction, kind: "cancel" | "confirm") =>
  action.variant ?? (kind === "confirm" ? "prominent" : "plain");

export const NATIVE_SHEET_ICONS = { cancel: "x", confirm: "check" } as const satisfies Record<
  "cancel" | "confirm",
  NativeIconName
>;

export interface NativeMenuItem {
  label: string;
  icon?: NativeIconName;
  muted?: boolean;
  destructive?: boolean;
  disabled?: boolean;
  checked?: boolean;
  subtitle?: string;
  onPress?: () => void;
  submenu?: ReadonlyArray<NativeMenuItem>;
  inline?: boolean;
}

export interface NativeSheetChromeProps {
  title: string;
  cancel?: NativeSheetAction;
  confirm?: NativeSheetAction;
  search?: NativeSheetSearch;
  surface?: NativeSheetSurface;
  children: ReactNode;
}
