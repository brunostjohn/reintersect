import { m } from "@reintersect/copy/messages";
import { useQuery } from "@reintersect/database/zero/react";
import { Text } from "@reintersect/ui-react-native";
import { queries } from "@reintersect/zero";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect } from "react";
import { CircleStatusesPanel } from "@/components/circles/settings/CircleStatusesPanel";
import { CircleStatusesSkeleton } from "@/components/circles/settings/CircleStatusesSkeleton";
import { useCircleChatSettings } from "@/components/circles/settings/useCircleChatSettings";
import {
  CIRCLE_NOT_FOUND_MESSAGE,
  useCircleSettings,
} from "@/components/circles/settings/useCircleSettings";
import { useCircleConnection } from "@/components/connect/useCircleConnection";
import { NotFoundState } from "@/components/NotFoundState";
import { SettingsScaffold } from "@/components/settings/SettingsScaffold";

export default function CircleStatusesSettingsScreen() {
  const router = useRouter();
  const { slug } = useLocalSearchParams<{ slug: string }>();
  const { circle, notFound, canManage } = useCircleSettings(slug);
  const [membership] = useQuery(queries.circles.meMember({ teamSlug: slug }));
  const chatSettings = useCircleChatSettings(circle?.id);
  const connection = useCircleConnection(circle?.id);
  const leaving = chatSettings.state === "posts" || chatSettings.state === "unavailable";
  const canEdit = membership !== undefined && connection.writable;

  useEffect(() => {
    if (leaving) router.replace(`/circle/${slug}/settings`);
  }, [leaving, router, slug]);

  return (
    <SettingsScaffold
      testID="circleStatusesSettingsScreen"
      title={m.circle_chat_settings_statuses_title()}
    >
      {notFound ? <NotFoundState message={CIRCLE_NOT_FOUND_MESSAGE} /> : null}
      {circle && !leaving ? (
        <Text className="mx-4 mt-4 text-[13px] text-muted-foreground leading-[18px]">
          {m.circle_chat_settings_statuses_description()}
        </Text>
      ) : null}
      {circle && chatSettings.state === "chat" ? (
        <CircleStatusesPanel teamId={circle.id} canManage={canManage} canEdit={canEdit} />
      ) : null}
      {!notFound && chatSettings.state === "pending" ? <CircleStatusesSkeleton /> : null}
    </SettingsScaffold>
  );
}
