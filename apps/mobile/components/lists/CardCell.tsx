import type { ReactNode } from "react";
import type { CardEdge } from "./types";
import { cn } from "@reintersect/ui-react-native";
import { View } from "react-native";
import { endsCard, startsCard } from "./cardSectionItems";

export interface CardCellProps {
  edge: CardEdge;
  divided?: boolean;
  className?: string;
  testID?: string;
  children: ReactNode;
}

export const CardCell = ({ edge, divided = false, className, testID, children }: CardCellProps) => (
  <View
    testID={testID}
    className={cn(
      "mx-4 overflow-hidden border-border border-x",
      startsCard(edge) ? "rounded-t-xl border-t" : divided && "border-t",
      endsCard(edge) && "rounded-b-xl border-b",
      className,
    )}
  >
    {children}
  </View>
);
