import { queries } from "@reintersect/backend/zero";
import { useQuery } from "@reintersect/database/zero/react";
import { Avatar, Button, Text } from "@reintersect/ui-react-native";
import { useMemo } from "react";
import { ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { auth, wrapApollo } from "@/lib";

export default function Index() {
  const insets = useSafeAreaInsets();

  const { data: org } = auth.useActiveOrganization();
  const { data: member } = auth.useActiveMember();

  const [circles] = useQuery(queries.circles.myCircles());
  const [people] = useQuery(queries.people.myPeople());
  const [notifications] = useQuery(
    queries.notifications.paginated({
      dir: "backward",
      limit: 100,
      isRead: false,
    }),
  );

  const teamNotificationCounts = useMemo(
    () =>
      notifications
        ?.filter(({ isRead }) => !isRead)
        // @ts-expect-error - this exists
        .filter(({ data: { tags } }) => tags?.includes("circles"))
        .reduce(
          // @ts-expect-error - this exists
          (acc, { data: { circleId } }) => {
            if (circleId) {
              acc[circleId as string] = (acc[circleId as string] || 0) + 1;
            }
            return acc;
          },
          {} as Record<string, number>,
        ),
    [notifications],
  );

  const personNotificationCounts = useMemo(
    () =>
      notifications
        ?.filter(({ isRead }) => !isRead)
        // @ts-expect-error - this exists
        .filter(({ data: { tags } }) => tags?.includes("people"))
        .reduce(
          // @ts-expect-error - this exists
          (acc, { data: { personId } }) => {
            if (personId) {
              acc[personId as string] = (acc[personId as string] || 0) + 1;
            }
            return acc;
          },
          {} as Record<string, number>,
        ),
    [notifications],
  );

  return (
    <>
      <View
        className="bg-muted flex flex-row items-center gap-3 p-4"
        style={{ paddingTop: insets.top }}
      >
        <Avatar.Root
          alt={`${org?.name} Avatar`}
          className="border-muted-foreground web:border-0 web:ring-2 web:ring-background rounded-lg border-2 bg-muted-foreground"
        >
          <Avatar.Image source={{ uri: wrapApollo(org?.logo) }} />
          <Avatar.Fallback className="bg-muted-foreground">
            <Text>
              {org?.name?.charAt(0).toUpperCase()}
              {org?.name?.charAt(1).toUpperCase()}
            </Text>
          </Avatar.Fallback>
        </Avatar.Root>
        <Text className="text-lg font-bold">{org?.name}</Text>
      </View>
      <ScrollView>
        <View className="flex flex-col gap-2 pt-4 mb-4">
          <Text className="uppercase font-semibold text-muted-foreground text-sm ml-4">
            Circles
          </Text>
          {circles.map((circle) => (
            <Button key={circle.id} className="items-center justify-start" variant="ghost">
              <Text className="text-left text-lg">{circle.team?.emoji}</Text>
              <Text className="text-left tracking-tight mt-[4]">{circle.team?.name}</Text>
              {teamNotificationCounts[circle.id] > 0 && (
                <View className="flex flex-row items-center gap-1 bg-foreground rounded-full px-2 py-1 mt-[2] ml-auto">
                  <Text className="text-xs text-background leading-none mt-[2]">
                    {teamNotificationCounts[circle.id] ?? 0}
                  </Text>
                </View>
              )}
            </Button>
          ))}
        </View>
        <View className="flex flex-col gap-2 py-4" style={{ marginBottom: insets.bottom }}>
          <Text className="uppercase font-semibold text-muted-foreground text-sm ml-4">People</Text>
          {people.map((person) => (
            <Button key={person.id} className="items-center justify-start" variant="ghost">
              <Avatar.Root
                alt={`${person.user?.firstName} ${person.user?.lastName} Avatar`}
                className="h-6 w-6"
              >
                <Avatar.Image source={{ uri: wrapApollo(person.user?.image) }} />
                <Avatar.Fallback>
                  <Text className="text-[0.6rem]">
                    {person.user?.firstName?.charAt(0).toUpperCase()}
                    {person.user?.lastName?.charAt(0).toUpperCase()}
                  </Text>
                </Avatar.Fallback>
              </Avatar.Root>
              <Text className="text-left">
                {person.user?.firstName} {person.user?.lastName}
              </Text>
              {personNotificationCounts[person.id] > 0 && (
                <View className="flex flex-row items-center gap-1 bg-foreground rounded-full px-2 py-1 mt-[2] ml-auto">
                  <Text className="text-xs text-background leading-none mt-[2]">
                    {personNotificationCounts[person.id] ?? 0}
                  </Text>
                </View>
              )}
            </Button>
          ))}
        </View>
      </ScrollView>
    </>
  );
}
