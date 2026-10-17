import { m } from "@reintersect/copy/messages";
import { useLocalSearchParams } from "expo-router";
import {
  CIRCLE_NOT_FOUND_MESSAGE,
  useCircleSettings,
} from "@/components/circles/settings/useCircleSettings";
import { NotFoundState } from "@/components/NotFoundState";
import { CustomEmojiManager } from "@/components/settings/emoji/CustomEmojiManager";
import { SettingsScaffold } from "@/components/settings/SettingsScaffold";

export default function CircleEmojiSettingsScreen() {
  const { slug } = useLocalSearchParams<{ slug: string }>();
  const { circle, notFound, canManage } = useCircleSettings(slug);

  if (circle) {
    return (
      <CustomEmojiManager
        title={m.common_labels_emoji()}
        testID="circleEmojiSettingsScreen"
        teamId={circle.id}
        circleName={circle.name}
        canManage={canManage}
      />
    );
  }

  return (
    <SettingsScaffold title={m.common_labels_emoji()} testID="circleEmojiSettingsScreen">
      {notFound ? <NotFoundState message={CIRCLE_NOT_FOUND_MESSAGE} /> : null}
    </SettingsScaffold>
  );
}
