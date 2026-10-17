import { m } from "@reintersect/copy/messages";
import { useZero } from "@reintersect/database/zero/react";
import { isEveryoneCircle } from "@reintersect/effect/schema";
import { mutators } from "@reintersect/zero";
import { useLocalSearchParams } from "expo-router";
import { Globe, Lock } from "lucide-react-native";
import { confirmVisibilityChange } from "@/components/circles/settings/memberMenu";
import {
  CIRCLE_NOT_FOUND_MESSAGE,
  useCircleSettings,
} from "@/components/circles/settings/useCircleSettings";
import { VisibilityOptions } from "@/components/circles/VisibilityOption";
import { NotFoundState } from "@/components/NotFoundState";
import { Icon } from "@/components/native/Icon";
import { InsetGroup } from "@/components/native/InsetGroup";
import { SettingsItem } from "@/components/settings/SettingsItem";
import { SettingsScaffold } from "@/components/settings/SettingsScaffold";
import { runMutation } from "@/lib/runMutation";

interface ReadOnlyAccessProps {
  isOpen: boolean;
  everyoneCircle: boolean;
}

const ReadOnlyAccess = ({ isOpen, everyoneCircle }: ReadOnlyAccessProps) => (
  <InsetGroup testID="circleSettingsVisibility" header={m.sidebar_circles_form_visibility_label()}>
    <SettingsItem
      title={isOpen ? m.common_actions_open() : m.common_labels_state_closed()}
      subtitle={
        isOpen
          ? m.mobile_settings_access_everyone_in_your_workspace_can()
          : m.mobile_settings_access_only_members_you_add_can()
      }
      leading={<Icon icon={isOpen ? Globe : Lock} size={16} tone="secondary" />}
      separator={everyoneCircle}
      size="regular"
    />
    {everyoneCircle ? (
      <SettingsItem
        testID="circleSettingsEveryone"
        title={m.settings_circle_access_everyone_label()}
        subtitle={m.settings_circle_access_everyone_description()}
        size="regular"
      />
    ) : null}
  </InsetGroup>
);

export default function CircleAccessSettingsScreen() {
  const z = useZero();
  const { slug } = useLocalSearchParams<{ slug: string }>();
  const { circle, notFound, canManage } = useCircleSettings(slug);
  const isOpen = circle?.visibility === "public";
  const everyoneCircle = isEveryoneCircle({ joinPolicy: circle?.joinPolicy });
  const editable = canManage && !everyoneCircle;

  const changeVisibility = () => {
    if (!circle) return;
    confirmVisibilityChange({
      isOpen,
      makeClosed: () => runMutation(z.mutate(mutators.team.transitionToPrivate({ id: circle.id }))),
      makeOpen: () =>
        runMutation(
          z.mutate(mutators.team.transitionToPublic({ createdAt: Date.now(), id: circle.id })),
        ),
    });
  };

  return (
    <SettingsScaffold testID="circleSettingsAccessScreen" title={m.common_labels_access()}>
      {notFound ? <NotFoundState message={CIRCLE_NOT_FOUND_MESSAGE} /> : null}
      {circle && editable ? (
        <VisibilityOptions
          testID="circleSettingsVisibility"
          value={isOpen ? "public" : "private"}
          onChange={changeVisibility}
        />
      ) : null}
      {circle && !editable ? (
        <ReadOnlyAccess isOpen={isOpen} everyoneCircle={everyoneCircle} />
      ) : null}
    </SettingsScaffold>
  );
}
