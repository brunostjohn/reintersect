import { Text } from "@reintersect/ui-react-native";

const MAX_DISPLAY = 99;

export interface HomeUnreadCountProps {
  readonly count: number;
}

export const HomeUnreadCount = ({ count }: HomeUnreadCountProps) => (
  <Text className="min-w-5 text-center font-medium text-footnote text-foreground tabular-nums">
    {count > MAX_DISPLAY ? `${MAX_DISPLAY}+` : count}
  </Text>
);
