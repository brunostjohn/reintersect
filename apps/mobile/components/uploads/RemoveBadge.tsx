import { X } from "lucide-react-native";
import { View } from "react-native";
import { Icon } from "@/components/native/Icon";

export const RemoveBadge = () => (
  <View className="size-5 items-center justify-center rounded-full border-[1.5px] border-white bg-zinc-600">
    <Icon icon={X} size={12} color="white" strokeWidth={2.5} />
  </View>
);
