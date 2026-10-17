import type { CloseThen } from "@/components/profileCard/CardFrame";
import { m } from "@reintersect/copy/messages";
import { useQuery } from "@reintersect/database/zero/react";
import { queries } from "@reintersect/zero";
import { useRouter } from "expo-router";
import { useState } from "react";
import { ScrollView } from "react-native";
import Animated, { useReducedMotion } from "react-native-reanimated";
import { GlassSheet } from "@/components/native/GlassSheet";
import { presenceFadeIn } from "@/components/native/presenceMotion";
import { CardMessage } from "@/components/profileCard/CardFrame";
import { useCardPresent } from "@/components/profileCard/useCardPresent";
import { useCircleMemberCount } from "@/hooks/useCircleMemberCount";
import { CircleCard } from "./CircleCard";
import { useCircleCardData } from "./useCircleCardData";

interface CircleCardBodyProps {
  slug: string;
  closeThen: CloseThen;
  onRetry: () => void;
}

const CircleCardBody = ({ slug, closeThen, onRetry }: CircleCardBodyProps) => {
  const router = useRouter();
  const reduceMotion = useReducedMotion();
  const card = useCircleCardData(slug);
  const [late] = useState(card.circle === undefined);

  if (card.state === "failed") {
    return <CardMessage message={m.circle_about_load_failed()} onRetry={onRetry} />;
  }
  if (card.state === "unavailable") {
    return <CardMessage message={m.mobile_status_profile_circle_unavailable()} />;
  }
  if (card.circle === undefined) return null;

  return (
    <Animated.View entering={late ? presenceFadeIn(reduceMotion) : undefined}>
      <CircleCard
        circle={card.circle}
        faces={card.faces}
        memberCount={card.memberCount}
        action={card.action}
        joinPending={card.joinPending}
        onJoin={card.join}
        onOpen={() => closeThen(() => router.push(`/circle/${slug}`))}
      />
    </Animated.View>
  );
};

export interface CircleCardSheetProps {
  slug: string;
  open: boolean;
  onClose: () => void;
  onDismiss: () => void;
  closeThen: CloseThen;
}

export const CircleCardSheet = ({
  slug,
  open,
  onClose,
  onDismiss,
  closeThen,
}: CircleCardSheetProps) => {
  const [attempt, setAttempt] = useState(0);
  const [circle, circleDetails] = useQuery(queries.circles.thisCircle({ circleSlug: slug }));
  const [membership, membershipDetails] = useQuery(queries.circles.meMember({ teamSlug: slug }));
  const memberCount = useCircleMemberCount(slug);
  const circleSettled = circleDetails.type === "complete" || circleDetails.type === "error";
  const membershipKnown = membership !== undefined || membershipDetails.type === "complete";
  const known = circle === undefined ? circleSettled : membershipKnown && memberCount !== undefined;
  const present = useCardPresent({ open, known });

  return (
    <GlassSheet
      open={present}
      onClose={onClose}
      onDismiss={onDismiss}
      underGrabber
      testID="circleCardSheet"
    >
      <ScrollView>
        <CircleCardBody
          key={attempt}
          slug={slug}
          closeThen={closeThen}
          onRetry={() => setAttempt((current) => current + 1)}
        />
      </ScrollView>
    </GlassSheet>
  );
};
