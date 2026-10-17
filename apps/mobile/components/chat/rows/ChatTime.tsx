/** @jsxImportSource react */
import { Text as ClassText, cn } from "@reintersect/ui-react-native";
import { StyleSheet, Text } from "react-native";
import { useResolvedScheme } from "@/hooks/useTheme";
import { clockTime } from "@/lib/calendarTime";
import { byScheme, ROW_FONT } from "./rowStyles";

export const CHAT_TIME_CLASS = "font-sans text-[10.4px] text-muted-foreground leading-5";

const SCHEMED = byScheme((theme) =>
  StyleSheet.create({
    time: {
      ...ROW_FONT,
      color: theme.mutedForeground,
      flexShrink: 0,
      fontSize: 10.4,
      lineHeight: 20,
    },
  }),
);

export interface ChatTimeProps {
  at: number;
  className?: string;
}

export const ChatTime = ({ at, className }: ChatTimeProps) => {
  const scheme = useResolvedScheme();

  if (className !== undefined) {
    return (
      <ClassText numberOfLines={1} className={cn("shrink-0", CHAT_TIME_CLASS, className)}>
        {clockTime(at)}
      </ClassText>
    );
  }

  return (
    <Text numberOfLines={1} lineBreakStrategyIOS="push-out" style={SCHEMED[scheme].time}>
      {clockTime(at)}
    </Text>
  );
};
