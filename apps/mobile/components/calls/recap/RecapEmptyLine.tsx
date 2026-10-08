import { Text } from "@reintersect/ui-react-native";

export const RecapEmptyLine = ({ message }: { message: string }) => (
  <Text className="mx-4 mt-5 text-[15px] text-muted-foreground leading-[21px]">{message}</Text>
);
