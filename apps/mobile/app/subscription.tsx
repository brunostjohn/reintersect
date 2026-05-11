import { Button, Text } from "@reintersect/ui-react-native";
import { useMutation } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { ChevronLeftIcon } from "lucide-react-native";
import { useColorScheme } from "nativewind";
import { View } from "react-native";
import { Logo } from "@/components/icons";
import { THEME } from "@/lib";
import { auth } from "@/lib/auth";

export default function Subscription() {
  const { colorScheme } = useColorScheme();
  const router = useRouter();

  const signOutMutation = useMutation({
    mutationFn: async () => {
      await auth.signOut({
        fetchOptions: {
          throw: true,
        },
      });

      router.push("/login");
    },
  });

  return (
    <View className="flex-1 items-center justify-center gap-6 p-8">
      <View className="flex flex-col items-center justify-center gap-2">
        <Logo height={50} width={50} />
        <View className="flex flex-col items-center justify-center gap-0">
          <Text variant="h3" className="font-sans">
            Reintersect
          </Text>
          <Text variant="muted">Your subscription is not active.</Text>
        </View>
      </View>
      <View className="flex flex-col items-center text-center justify-center gap-4 w-full">
        <Text className="text-center">
          Please subscribe to continue using Reintersect. You can do so in the web app.
        </Text>
      </View>
      <Button
        variant="ghost"
        className="w-full"
        disabled={signOutMutation.isPending}
        onPress={() => signOutMutation.mutate()}
      >
        <ChevronLeftIcon color={THEME[colorScheme ?? "dark"].mutedForeground} />
        <Text className="text-muted-foreground">Go Back</Text>
      </Button>
    </View>
  );
}
