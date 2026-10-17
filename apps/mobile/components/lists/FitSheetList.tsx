import type { LegendListProps } from "@legendapp/list/react-native";
import { LegendList } from "@legendapp/list/react-native";
import { View } from "react-native";
import { GLASS_SHEET_GRABBER_CLEARANCE } from "@/components/native/GlassSheet";
import { useFitListHeight } from "./useFitListHeight";

export interface FitSheetListProps<T> extends LegendListProps<T> {
  estimate: number;
  estimatedItemSize: number;
  reserved?: number;
}

export const FitSheetList = <T,>({
  estimate,
  reserved = GLASS_SHEET_GRABBER_CLEARANCE,
  onContentSizeChange,
  ...props
}: FitSheetListProps<T>) => {
  const list = useFitListHeight({ estimate, reserved });

  return (
    <View style={{ height: list.height }}>
      <LegendList
        {...props}
        recycleItems
        onContentSizeChange={(width, height) => {
          list.onContentSizeChange(width, height);
          onContentSizeChange?.(width, height);
        }}
      />
    </View>
  );
};
