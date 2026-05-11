import { Button, Text } from "@reintersect/ui-react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { ChevronLeftIcon } from "lucide-react-native";
import { useColorScheme } from "nativewind";
import { View } from "react-native";
import { Logo } from "@/components/icons";
import { THEME } from "@/lib";

export default function Waitlist() {
  const { colorScheme } = useColorScheme();
  const router = useRouter();
  const { alreadyOnWaitlist: alreadyOnWaitlistParam } = useLocalSearchParams<{
    alreadyOnWaitlist?: string;
  }>();

  const alreadyOnWaitlist = alreadyOnWaitlistParam === "true";

  return (
    <View className="flex-1 items-center justify-center gap-6 p-8">
      <View className="flex flex-col items-center justify-center gap-2">
        <Logo height={50} width={50} />
        <View className="flex flex-col items-center justify-center gap-0">
          <Text variant="h3" className="font-sans">
            Reintersect
          </Text>
          <Text variant="muted">You're on the waitlist.</Text>
        </View>
      </View>
      <View className="flex flex-col items-center text-center justify-center gap-4 w-full">
        {alreadyOnWaitlist ? (
          <Text className="text-center">
            You are already on the waitlist. We'll notify you when your account is ready.
          </Text>
        ) : (
          <Text className="text-center">
            We've added you to the waitlist. We'll notify you when your account is ready.
          </Text>
        )}

        <Text className="text-center">
          If you've received an invitation, use it to skip the wait and get started!
        </Text>
      </View>
      <Button variant="ghost" className="w-full" onPress={() => router.push("/login")}>
        <ChevronLeftIcon color={THEME[colorScheme ?? "dark"].mutedForeground} />
        <Text className="text-muted-foreground">Go Back</Text>
      </Button>
    </View>
  );
}
