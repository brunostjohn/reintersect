import type { ConversationCard } from "@/components/chat/model/cardTypes";
import { cn, Text } from "@reintersect/ui-react-native";
import { MachineText } from "@/components/circleChat/machine/MachineText";

export interface PaneTitleProps {
  card: Pick<ConversationCard, "title" | "titleSource">;
  lines: number;
  className: string;
}

export const PaneTitle = ({ card, lines, className }: PaneTitleProps) =>
  card.titleSource === "machine" ? (
    <MachineText
      text={card.title}
      numberOfLines={lines}
      className={cn("text-foreground", className)}
    />
  ) : (
    <Text
      accessibilityRole="header"
      numberOfLines={lines}
      className={cn("min-w-0 text-foreground", className)}
    >
      {card.title}
    </Text>
  );
