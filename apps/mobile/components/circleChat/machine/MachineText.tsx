import { m } from "@reintersect/copy/messages";
import { cn, Text } from "@reintersect/ui-react-native";

export interface MachineTextProps {
  text: string;
  numberOfLines?: number;
  announce?: boolean;
  className?: string;
}

export const MachineText = ({
  text,
  numberOfLines,
  announce = true,
  className,
}: MachineTextProps) => (
  <Text
    numberOfLines={numberOfLines}
    accessibilityLabel={announce ? `${m.circle_chat_machine_written()}: ${text}` : undefined}
    className={cn("min-w-0 font-sans text-muted-foreground", className)}
    testID="machineText"
  >
    {text}
  </Text>
);
