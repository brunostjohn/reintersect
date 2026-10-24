import { m } from "@reintersect/copy/messages";
import { useMutation } from "@tanstack/react-query";
import { Effect } from "effect";
import { useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { useWindowDimensions } from "react-native";
import Animated, { useReducedMotion } from "react-native-reanimated";
import { circleBannerSource } from "@/components/circles/circleBanner";
import {
  CircleAgentLevelSection,
  useCircleAgentLevel,
} from "@/components/circles/settings/CircleAgentLevelSection";
import { CircleBannerUpload } from "@/components/circles/settings/CircleBannerUpload";
import { CircleDescriptionField } from "@/components/circles/settings/CircleDescriptionField";
import { CircleKindSection } from "@/components/circles/settings/CircleKindSection";
import { useCircleChatSettings } from "@/components/circles/settings/useCircleChatSettings";
import {
  CIRCLE_NOT_FOUND_MESSAGE,
  useCircleSettings,
} from "@/components/circles/settings/useCircleSettings";
import { NotFoundState } from "@/components/NotFoundState";
import { presenceFadeIn } from "@/components/native/presenceMotion";
import { SettingsScaffold } from "@/components/settings/SettingsScaffold";
import { useAuthHeaders } from "@/hooks/useAuthHeaders";
import { APIClient } from "@/lib/effect/api";
import { eq } from "@/lib/effect/client";
import { createImagePickerUpload } from "@/lib/imagePickerUpload";

const updateTeamBanner = Effect.fnUntraced(function* (options: {
  slug: string;
  payload: FormData;
}) {
  const client = yield* APIClient;
  return yield* client.Teams.updateTeam({ path: { slug: options.slug }, payload: options.payload });
});

export default function CircleGeneralSettingsScreen() {
  const { slug } = useLocalSearchParams<{ slug: string }>();
  const { width } = useWindowDimensions();
  const authHeaders = useAuthHeaders();
  const { circle, notFound, canManage, meMemberSettled } = useCircleSettings(slug);
  const chatSettings = useCircleChatSettings(circle?.id);
  const agentLevel = useCircleAgentLevel({ circle, canManage, roleSettled: meMemberSettled });
  const ready = circle !== undefined && agentLevel.kind !== "pending";
  const [readyAtMount] = useState(ready);
  const reduceMotion = useReducedMotion();

  const bannerMutation = useMutation(
    eq.mutationOptions({
      mutationFn: (payload: FormData) => updateTeamBanner({ payload, slug }),
      mutationKey: ["updateCircleBanner", slug],
    }),
  );

  const pickBanner = createImagePickerUpload({
    aspect: [44, 9],
    errorTitle: m.mobile_settings_general_couldn_t_update_the_banner(),
    field: "banner",
    filename: "banner.jpg",
    maxDimension: 1760,
    upload: bannerMutation.mutateAsync,
  });

  const bannerSource = circleBannerSource({
    headers: authHeaders,
    image: circle?.image ?? null,
    imageTransformedAt: circle?.imageTransformedAt,
    slug,
    width,
  });

  return (
    <SettingsScaffold testID="circleSettingsGeneralScreen" title={m.common_labels_general()}>
      {notFound ? <NotFoundState message={CIRCLE_NOT_FOUND_MESSAGE} /> : null}
      {circle && ready ? (
        <Animated.View entering={readyAtMount ? undefined : presenceFadeIn(reduceMotion)}>
          <CircleBannerUpload
            bannerSource={bannerSource}
            circleName={circle.name}
            canManage={canManage}
            pending={bannerMutation.isPending}
            onPress={() => {
              void pickBanner();
            }}
          />
          <CircleDescriptionField
            key={circle.id}
            circleId={circle.id}
            description={circle.description}
            editable={canManage}
          />
          {canManage && chatSettings.kindEditable && chatSettings.kind ? (
            <CircleKindSection
              teamId={circle.id}
              circleName={circle.name}
              kind={chatSettings.kind}
              lockedKind={chatSettings.kindLock}
            />
          ) : null}
          {agentLevel.kind === "ready" ? (
            <CircleAgentLevelSection
              teamId={agentLevel.teamId}
              level={agentLevel.level}
              canEdit={agentLevel.canEdit}
              needsSubscription={agentLevel.needsSubscription}
            />
          ) : null}
        </Animated.View>
      ) : null}
    </SettingsScaffold>
  );
}
