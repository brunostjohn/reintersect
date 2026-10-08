import { m } from "@reintersect/copy/messages";
import { Button, Text } from "@reintersect/ui-react-native";
import { useRouter } from "expo-router";
import { Unlink } from "lucide-react-native";
import { AuthScaffold } from "@/components/auth/AuthScaffold";

export default function NotFound() {
  const router = useRouter();

  return (
    <AuthScaffold
      testID="notFoundScreen"
      icon={Unlink}
      title={m.mobile_not_found_title()}
      subtitle={m.mobile_not_found_body()}
    >
      <Button testID="notFoundGoHome" onPress={() => router.replace("/")}>
        <Text>{m.mobile_not_found_go_home()}</Text>
      </Button>
    </AuthScaffold>
  );
}
