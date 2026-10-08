import type { SettingsValueOption } from "@/components/settings/SettingsControls";
import type { AgentNoun } from "@/hooks/useAgentNoun";
import type { AppearancePreference } from "@/hooks/useAppearancePreference";
import { m } from "@reintersect/copy/messages";
import { captureException } from "@sentry/react-native";
import { Monitor, Moon, Sun } from "lucide-react-native";
import { InsetGroup } from "@/components/native/InsetGroup";
import { useAgentsEnabled } from "@/components/PosthogTracker";
import { SettingsValueRow } from "@/components/settings/SettingsControls";
import { SettingsRowDivider, SettingsScaffold } from "@/components/settings/SettingsScaffold";
import { useAgentNoun } from "@/hooks/useAgentNoun";
import { useAppearancePreference } from "@/hooks/useAppearancePreference";
import { showToast } from "@/lib/toast";

export default function PreferencesScreen() {
  const appearance = useAppearancePreference();
  const agentNoun = useAgentNoun();
  const agentsEnabled = useAgentsEnabled() === true;

  const themeOptions: SettingsValueOption<AppearancePreference>[] = [
    { icon: Sun, label: m.settings_user_preferences_theme_light(), value: "light" },
    { icon: Moon, label: m.settings_user_preferences_theme_dark(), value: "dark" },
    { icon: Monitor, label: m.settings_user_preferences_theme_system(), value: "system" },
  ];
  const nounOptions: SettingsValueOption<AgentNoun>[] = [
    { value: "agent", label: m.settings_user_preferences_noun_agents() },
    { value: "clanker", label: m.settings_user_preferences_noun_clankers() },
    { value: "meeseeks", label: m.settings_user_preferences_noun_meeseeks() },
  ];

  const save = async (choice: () => Promise<void>) => {
    try {
      await choice();
    } catch (error) {
      captureException(error);
      showToast({ kind: "error", title: m.common_feedback_please_try_again() });
    }
  };

  return (
    <SettingsScaffold testID="settingsPreferencesScreen" title={m.settings_user_nav_preferences()}>
      <InsetGroup header={m.settings_user_preferences_appearance()}>
        <SettingsValueRow
          testID="appearancePreferenceRow"
          label={m.settings_user_preferences_theme_label()}
          description={m.settings_user_preferences_theme_description()}
          value={appearance.preference}
          options={themeOptions}
          onChange={(value) => void save(() => appearance.choose(value))}
        />
        {agentsEnabled ? (
          <>
            <SettingsRowDivider />
            <SettingsValueRow
              testID="agentNounPreferenceRow"
              label={m.settings_user_preferences_terminology_label()}
              description={m.settings_user_preferences_terminology_description()}
              value={agentNoun.current}
              options={nounOptions}
              onChange={(value) => void save(() => agentNoun.choose(value))}
            />
          </>
        ) : null}
      </InsetGroup>
    </SettingsScaffold>
  );
}
