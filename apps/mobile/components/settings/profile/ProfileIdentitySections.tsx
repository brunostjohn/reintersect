import type { ProfileNameField } from "./types";
import { m } from "@reintersect/copy/messages";
import { useZero } from "@reintersect/database/zero/react";
import { Text } from "@reintersect/ui-react-native";
import { mutators } from "@reintersect/zero";
import { View } from "react-native";
import {
  SettingsCard,
  SettingsRowDivider,
  SettingsSectionLabel,
} from "@/components/settings/SettingsScaffold";
import { AutosaveField } from "./AutosaveField";
import { ProfilePhotoRow } from "./ProfilePhotoRow";
import { useSaveFailures } from "./useSaveFailures";

const requireName = (message: string) => (value: string) =>
  value.length === 0 ? message : undefined;

export interface ProfileIdentitySectionsProps {
  firstName: string;
  lastName: string;
  subtitle: string;
  workspaceName: string;
}

export const ProfileIdentitySections = ({
  firstName,
  lastName,
  subtitle,
  workspaceName,
}: ProfileIdentitySectionsProps) => {
  const z = useZero();
  const failures = useSaveFailures<ProfileNameField>();

  return (
    <>
      <SettingsSectionLabel>{m.settings_user_profile_you_heading()}</SettingsSectionLabel>
      <SettingsCard>
        <ProfilePhotoRow />
        <SettingsRowDivider />
        <View
          accessibilityLabel={m.settings_user_profile_name_title()}
          className="gap-3 px-4 pt-3 pb-2"
        >
          <AutosaveField
            testID="settingsFirstNameInput"
            label={m.settings_user_profile_first_name()}
            value={firstName}
            autoComplete="given-name"
            textContentType="givenName"
            autoCapitalize="words"
            sharedLine
            failure={failures.failure("firstName")}
            validate={requireName(m.settings_user_profile_first_name_required())}
            onSave={(next) =>
              failures.track(["firstName"], () =>
                z.mutate(mutators.member.updateProfile({ firstName: next })),
              )
            }
          />
          <AutosaveField
            testID="settingsLastNameInput"
            label={m.settings_user_profile_last_name()}
            value={lastName}
            autoComplete="family-name"
            textContentType="familyName"
            autoCapitalize="words"
            sharedLine
            failure={failures.failure("lastName")}
            validate={requireName(m.settings_user_profile_last_name_required())}
            onSave={(next) =>
              failures.track(["lastName"], () =>
                z.mutate(mutators.member.updateProfile({ lastName: next })),
              )
            }
          />
          <Text className="min-h-6 text-[13px] text-muted-foreground leading-5">
            {m.settings_user_profile_name_hint()}
          </Text>
        </View>
      </SettingsCard>

      <SettingsSectionLabel>
        {m.settings_user_profile_workspace_heading({ workspace: workspaceName })}
      </SettingsSectionLabel>
      <SettingsCard>
        <View className="px-4 pt-3 pb-2">
          <AutosaveField
            testID="settingsSubtitleInput"
            label={m.settings_user_profile_title_label()}
            value={subtitle}
            hint={m.settings_user_profile_title_hint({ workspace: workspaceName })}
            placeholder={m.settings_user_profile_title_placeholder()}
            autoComplete="organization-title"
            textContentType="jobTitle"
            autoCapitalize="sentences"
            failure={failures.failure("subtitle")}
            onSave={(next) =>
              failures.track(["subtitle"], () =>
                z.mutate(mutators.member.updateProfile({ subtitle: next })),
              )
            }
          />
        </View>
      </SettingsCard>
    </>
  );
};
