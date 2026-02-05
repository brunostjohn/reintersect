import { View } from "react-native";
import { cn } from "@/lib/utils";

function Root({
  className,
  ...props
}: React.ComponentProps<typeof View> & React.RefAttributes<View>) {
  return <View className={cn("bg-accent animate-pulse rounded-md", className)} {...props} />;
}

export { Root };
