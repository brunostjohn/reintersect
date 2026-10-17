import { m } from "@reintersect/copy/messages";
import { useQuery } from "@reintersect/database/zero/react";
import { NotificationKeys } from "@reintersect/effect/schema";
import { queries } from "@reintersect/zero";
import { useLocalSearchParams } from "expo-router";
import { Sticker } from "lucide-react-native";
import { View } from "react-native";
import { DmChat } from "@/components/dms/DmChat";
import { dmPersonSeeds } from "@/components/dms/dmPersonSeeds";
import { PartnerHeader } from "@/components/dms/PartnerHeader";
import { useDmJumpChannel } from "@/components/dms/useDmJump";
import { EmptyState } from "@/components/EmptyState";
import { useNotificationRead } from "@/hooks/useNotificationRead";
import { useSettledHeaderHeight } from "@/hooks/useSettledHeaderHeight";
import { useSetViewingDm } from "@/lib/presence/viewingDm";

const PersonNotFound = () => {
  const headerHeight = useSettledHeaderHeight();

  return (
    <View className="flex-1 justify-center bg-background" style={{ paddingTop: headerHeight }}>
      <EmptyState size="compact" icon={Sticker} message={m.dms_person_not_found()} />
    </View>
  );
};

interface DmReadMarksProps {
  readonly partnerId: string;
}

const DmReadMarks = ({ partnerId }: DmReadMarksProps) => {
  useNotificationRead(NotificationKeys.conversation(partnerId));

  return null;
};

export default function PersonThread() {
  const { id, message } = useLocalSearchParams<{ id: string; message?: string }>();
  const partnerId = typeof id === "string" ? id : undefined;
  const jump = useDmJumpChannel();
  const [livePerson, personDetails] = useQuery(
    partnerId !== undefined && queries.people.person({ memberId: partnerId }),
  );

  useSetViewingDm(partnerId);

  if (partnerId === undefined) return null;

  const notFound = personDetails.type === "complete" && livePerson === undefined;
  const person = livePerson ?? (notFound ? undefined : dmPersonSeeds.get(partnerId));

  return (
    <>
      <DmReadMarks partnerId={partnerId} />
      <PartnerHeader
        partnerId={partnerId}
        person={person}
        showMenu={!notFound}
        onJumpToMessage={jump.jump}
      />
      {notFound ? (
        <PersonNotFound />
      ) : (
        <DmChat
          key={partnerId}
          partnerId={partnerId}
          person={person}
          permalinkId={message ?? null}
          jump={jump}
        />
      )}
    </>
  );
}
