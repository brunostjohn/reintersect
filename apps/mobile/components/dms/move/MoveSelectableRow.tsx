import type { ReactNode } from "react";
import { cn } from "@reintersect/ui-react-native";
import { Pressable, StyleSheet, View } from "react-native";
import { haptics } from "@/lib/haptics";

const SKIPPED = { opacity: 0.45 };

export interface MoveSelectableRowProps {
  readonly active: boolean;
  readonly selectable: boolean;
  readonly selected: boolean;
  readonly label?: string;
  readonly onPick: () => void;
  readonly children: ReactNode;
}

export const MoveSelectableRow = ({
  active,
  selectable,
  selected,
  label,
  onPick,
  children,
}: MoveSelectableRowProps) => (
  <View
    className={cn(active && selected && "bg-muted/60")}
    style={active && !selectable ? SKIPPED : undefined}
    testID={active && selected ? "dmMoveSelectedRow" : undefined}
  >
    <View
      importantForAccessibility={active ? "no-hide-descendants" : "auto"}
      accessibilityElementsHidden={active}
    >
      {children}
    </View>
    {active ? (
      <Pressable
        accessible={selectable}
        accessibilityRole="checkbox"
        accessibilityState={{ checked: selected }}
        accessibilityLabel={label}
        onPress={() => {
          haptics.select();
          onPick();
        }}
        style={StyleSheet.absoluteFill}
        testID="dmMoveRowPick"
      />
    ) : null}
  </View>
);
