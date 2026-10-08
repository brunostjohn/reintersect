import type { NativeIconName } from "@/lib/nativeIcons.generated";

export interface ContextMenuItem {
  icon?: NativeIconName;
  label: string;
  destructive?: boolean;
  onPress: () => void;
}
