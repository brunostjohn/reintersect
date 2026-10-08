import { m } from "@reintersect/copy/messages";
import { useRouter } from "expo-router";
import { Plus, Shapes, Sticker } from "lucide-react-native";
import { EmptyState } from "@/components/EmptyState";
import { HomeCircleRow } from "@/components/home/HomeCircleRow";
import { HomeExternalCircles } from "@/components/home/HomeExternalCircles";
import { HomePersonRow } from "@/components/home/HomePersonRow";
import { ListError } from "@/components/ListError";
import { Icon } from "@/components/native/Icon";
import { ListRow } from "@/components/native/ListRow";
import { ListSection } from "@/components/native/ListSection";
import { OfflineState } from "@/components/OfflineState";
import { useFavouriteActions } from "@/hooks/useFavouriteActions";
import { useHomeData } from "@/hooks/useHomeData";
import { useMe } from "@/hooks/useMe";
import { memberDisplayName } from "@/lib/people";

type HomeData = ReturnType<typeof useHomeData>;
type Favourites = ReturnType<typeof useFavouriteActions>;

interface SectionProps {
  data: HomeData;
  favourites: Favourites;
  isAdminOrOwner: boolean;
  onRetry: () => void;
}

interface AddRowProps {
  label: string;
  onPress: () => void;
  testID: string;
}

const AddRow = ({ label, onPress, testID }: AddRowProps) => (
  <ListRow
    testID={testID}
    title={label}
    tone="label"
    leading={<Icon icon={Plus} size={18} tone="label" />}
    onPress={onPress}
  />
);

const CirclesSection = ({ data, favourites, isAdminOrOwner, onRetry }: SectionProps) => {
  const router = useRouter();

  if (data.circlesError) {
    return (
      <ListError
        message={m.sidebar_circles_load_failed()}
        action={{ label: m.common_actions_try_again(), onPress: onRetry }}
      />
    );
  }

  if (data.circlesEmpty) {
    return (
      <EmptyState
        testID="circlesEmptyState"
        size="compact"
        icon={Shapes}
        message={
          isAdminOrOwner ? m.sidebar_circles_empty_admin() : m.sidebar_circles_empty_member()
        }
        action={
          isAdminOrOwner
            ? {
                label: m.sidebar_circles_create_a_circle(),
                onPress: () => router.push("/circle/new"),
              }
            : undefined
        }
      />
    );
  }

  return (
    <>
      {data.circles.map(({ team, ...membership }) =>
        team && !team.external ? (
          <HomeCircleRow
            key={membership.id}
            team={team}
            membership={membership}
            unreadCount={data.teamUnreadCounts[team.id] ?? 0}
            favourites={favourites}
          />
        ) : null,
      )}
      {isAdminOrOwner ? (
        <AddRow
          testID="newCircleRow"
          label={m.sidebar_circles_create_a_circle()}
          onPress={() => router.push("/circle/new")}
        />
      ) : null}
    </>
  );
};

const PeopleSection = ({ data, favourites, isAdminOrOwner, onRetry }: SectionProps) => {
  const router = useRouter();

  if (data.peopleError) {
    return (
      <ListError
        message={m.sidebar_people_load_failed()}
        action={{ label: m.common_actions_try_again(), onPress: onRetry }}
      />
    );
  }

  if (data.peopleEmpty) {
    return (
      <EmptyState
        testID="peopleEmptyState"
        size="compact"
        icon={Sticker}
        message={isAdminOrOwner ? m.sidebar_people_empty_admin() : m.sidebar_people_empty_member()}
        action={
          isAdminOrOwner
            ? {
                label: m.sidebar_people_invite_your_team(),
                onPress: () => router.push("/settings/invites"),
              }
            : undefined
        }
      />
    );
  }

  return (
    <>
      {data.people.map((person) => (
        <HomePersonRow
          key={person.id}
          personId={person.id}
          name={memberDisplayName(person.user)}
          conversation={person.fromConversations[0]}
          lastMessage={person.fromChatMessages}
          favourites={favourites}
        />
      ))}
      {isAdminOrOwner ? (
        <AddRow
          testID="invitePersonRow"
          label={m.sidebar_people_invite_new_person()}
          onPress={() => router.push("/settings/invites")}
        />
      ) : null}
    </>
  );
};

export interface HomeBodyProps {
  onRetry: () => void;
}

export const HomeBody = ({ onRetry }: HomeBodyProps) => {
  const { isAdminOrOwner } = useMe();
  const data = useHomeData();
  const favourites = useFavouriteActions();

  if (data.offline) return <OfflineState />;
  if (data.isLoading) return null;

  return (
    <>
      <ListSection testID="homeCirclesHeader" title={m.common_labels_circles()} collapsible>
        <CirclesSection
          data={data}
          favourites={favourites}
          isAdminOrOwner={isAdminOrOwner}
          onRetry={onRetry}
        />
      </ListSection>
      <HomeExternalCircles data={data} favourites={favourites} />
      <ListSection testID="homePeopleHeader" title={m.common_labels_people()} collapsible>
        <PeopleSection
          data={data}
          favourites={favourites}
          isAdminOrOwner={isAdminOrOwner}
          onRetry={onRetry}
        />
      </ListSection>
    </>
  );
};
