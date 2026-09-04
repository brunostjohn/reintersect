import { ZeroProvider as RawZeroProvider } from "@reintersect/database/zero/react";
import { Text } from "@reintersect/ui-react-native";
import { mutators, schema } from "@reintersect/zero";
import { expoSQLiteStoreProvider } from "@rocicorp/zero/expo-sqlite";
import { captureException } from "@sentry/react-native";
import { Platform } from "react-native";
import { auth } from "@/lib/auth";
import { ZERO_URL } from "@/lib/constants";

export const ZeroProvider = ({ children }: { children: React.ReactNode }) => {
  const { data: sessionData, error: sessionError } = auth.useSession();
  const { data: memberData, error: memberError } = auth.useActiveMember();
  const cookie = auth.getCookie();

  if (sessionError || memberError) {
    captureException(sessionError || memberError);
  }

  if (!(sessionData && memberData)) return <Text>Loading...</Text>;

  return (
    <RawZeroProvider
      kvStore={Platform.OS !== "web" ? expoSQLiteStoreProvider() : "idb"}
      userID={sessionData.user.id}
      schema={schema}
      mutators={
        memberData.id && memberData.organizationId && sessionData.user.id ? mutators : undefined
      }
      context={{
        product: "mobile",
        memberId: memberData.id,
        orgId: memberData.organizationId,
        userId: sessionData.user.id,
      }}
      cacheURL={ZERO_URL}
      mutateHeaders={{ Cookie: cookie, "x-reintersect-product": "mobile" }}
      queryHeaders={{ Cookie: cookie, "x-reintersect-product": "mobile" }}
    >
      {children}
    </RawZeroProvider>
  );
};
