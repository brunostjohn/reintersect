import type { CloseThen } from "./CardFrame";
import { m } from "@reintersect/copy/messages";
import { useRouter } from "expo-router";
import { useState } from "react";
import { ScrollView } from "react-native";
import Animated, { useReducedMotion } from "react-native-reanimated";
import { GlassSheet } from "@/components/native/GlassSheet";
import { presenceFadeIn } from "@/components/native/presenceMotion";
import { useMyMemberId } from "@/lib/member";
import { CardMessage } from "./CardFrame";
import { MemberCard } from "./MemberCard";
import { PROFILE_CARD_SECTION } from "./memberProfile";
import { useCardPresent } from "./useCardPresent";
import { useMemberCardData } from "./useMemberCardData";

type MemberCardData = ReturnType<typeof useMemberCardData>;

interface ProfileCardBodyProps {
  memberId: string;
  card: MemberCardData;
  closeThen: CloseThen;
}

const ProfileCardBody = ({ memberId, card, closeThen }: ProfileCardBodyProps) => {
  const router = useRouter();
  const myMemberId = useMyMemberId();
  const reduceMotion = useReducedMotion();
  const [late] = useState(card.state === "loading");
  const { state, person, profile } = card;

  if (state === "failed") {
    return <CardMessage message={m.mobile_status_profile_load_failed()} onRetry={card.retry} />;
  }
  if (state === "unavailable") {
    return <CardMessage message={m.mobile_status_profile_unavailable()} />;
  }
  if (state === "loading" || person === undefined) return null;

  const openPrimary = () =>
    closeThen(() =>
      memberId === myMemberId
        ? router.push({ pathname: "/settings/profile", params: { section: PROFILE_CARD_SECTION } })
        : router.push(`/person/${memberId}`),
    );

  return (
    <Animated.View entering={late ? presenceFadeIn(reduceMotion) : undefined}>
      <MemberCard
        memberId={memberId}
        person={person}
        profile={profile}
        variant="sheet"
        onPrimary={openPrimary}
      />
    </Animated.View>
  );
};

export interface ProfileCardSheetProps {
  memberId: string;
  open: boolean;
  onClose: () => void;
  onDismiss: () => void;
  closeThen: CloseThen;
}

export const ProfileCardSheet = ({
  memberId,
  open,
  onClose,
  onDismiss,
  closeThen,
}: ProfileCardSheetProps) => {
  const card = useMemberCardData(memberId);
  const present = useCardPresent({ open, known: card.state !== "loading" });

  return (
    <GlassSheet
      open={present}
      onClose={onClose}
      onDismiss={onDismiss}
      underGrabber
      testID="profileCardSheet"
    >
      <ScrollView>
        <ProfileCardBody memberId={memberId} card={card} closeThen={closeThen} />
      </ScrollView>
    </GlassSheet>
  );
};
