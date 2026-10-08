import type { Conversation } from "@/components/dms/dmContext";
import { useQuery } from "@reintersect/database/zero/react";
import { Text } from "@reintersect/ui-react-native";
import { queries } from "@reintersect/zero";
import { Stack } from "expo-router";
import { StyleSheet, View } from "react-native";
import { AvatarWrapper } from "@/components/AvatarWrapper";
import { DMThreadMenu } from "@/components/dms/DMThreadMenu";
import { memberDisplayName } from "@/lib/people";
import { ScrollEdgeEffect } from "@/modules/scroll-edge-effect";

interface PartnerTitleProps {
  partnerId: string;
}

const PartnerTitle = ({ partnerId }: PartnerTitleProps) => {
  const [person] = useQuery(queries.people.person({ memberId: partnerId }));

  if (person === undefined) return null;

  return (
    <View
      testID="dmPartnerTitle"
      accessible
      accessibilityRole="header"
      className="max-w-64 flex-row items-center gap-2"
    >
      <ScrollEdgeEffect floating pointerEvents="none" style={StyleSheet.absoluteFill} />
      <AvatarWrapper memberId={partnerId} className="size-7" />
      <View className="min-w-0 shrink">
        <Text className="text-headline" numberOfLines={1}>
          {memberDisplayName(person.user)}
        </Text>
        {person.subtitle ? (
          <Text className="text-caption1 text-muted-foreground" numberOfLines={1}>
            {person.subtitle}
          </Text>
        ) : null}
      </View>
    </View>
  );
};

export interface PartnerHeaderProps {
  partnerId: string;
  title: string;
  conversation: Conversation | undefined;
  showMenu: boolean;
}

export const PartnerHeader = ({ partnerId, title, conversation, showMenu }: PartnerHeaderProps) => (
  <>
    <Stack.Screen options={{ headerTitle: () => <PartnerTitle partnerId={partnerId} />, title }} />
    {showMenu ? <DMThreadMenu partnerId={partnerId} conversation={conversation} /> : null}
  </>
);
