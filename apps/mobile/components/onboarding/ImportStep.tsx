import type { LucideIcon } from "lucide-react-native";
import type { ChatArchiveProvider } from "@/components/chatArchive/types";
import type { SetupStepProps } from "@/components/onboarding/types";
import { m } from "@reintersect/copy/messages";
import { captureException } from "@sentry/react-native";
import {
  Bookmark,
  DoorOpen,
  Hash,
  History,
  Megaphone,
  MessageSquare,
  MessagesSquare,
  SmilePlus,
  UsersRound,
} from "lucide-react-native";
import { Linking } from "react-native";
import { BrandLogo } from "@/components/brand/BrandLogo";
import { Icon } from "@/components/native/Icon";
import { OnboardingRow } from "@/components/onboarding/OnboardingRow";
import { OnboardingSection } from "@/components/onboarding/OnboardingSection";
import { OnboardingStepLayout } from "@/components/onboarding/OnboardingStepLayout";
import { importStepPath, importWizardPath } from "@/components/onboarding/steps";
import { importProviders } from "@/components/onboarding/useOnboardingSteps";
import { DASHBOARD_URL } from "@/lib/constants";

interface ImportScope {
  key: string;
  icon: LucideIcon;
  title: () => string;
  detail: () => string;
}

interface ProviderCopy {
  title: () => string;
  description: () => string;
  scopeHeading: () => string;
  handoff: () => string;
  scopes: readonly ImportScope[];
}

const PROVIDER_COPY: Record<ChatArchiveProvider, ProviderCopy> = {
  discord: {
    description: m.chat_import_discord_connect_description,
    handoff: m.mobile_onboarding_import_handoff,
    scopeHeading: m.chat_import_discord_connect_scope_heading,
    scopes: [
      {
        detail: m.chat_import_discord_connect_scope_read_detail,
        icon: MessagesSquare,
        key: "read",
        title: m.chat_import_discord_connect_scope_read_label,
      },
      {
        detail: m.chat_import_discord_connect_scope_window_detail,
        icon: History,
        key: "window",
        title: m.chat_import_discord_connect_scope_window_label,
      },
      {
        detail: m.chat_import_discord_connect_scope_post_detail,
        icon: Megaphone,
        key: "post",
        title: m.chat_import_discord_connect_scope_post_label,
      },
      {
        detail: m.chat_import_discord_connect_scope_leave_detail,
        icon: DoorOpen,
        key: "leave",
        title: m.chat_import_discord_connect_scope_leave_label,
      },
    ],
    title: m.chat_import_discord_connect_title,
  },
  slack: {
    description: m.chat_import_connect_description,
    handoff: m.mobile_onboarding_slack_handoff,
    scopeHeading: m.chat_import_read_scope_heading,
    scopes: [
      {
        detail: m.chat_import_read_scope_channels_detail,
        icon: Hash,
        key: "channels",
        title: m.chat_import_read_scope_channels_label,
      },
      {
        detail: m.chat_import_read_scope_people_detail,
        icon: UsersRound,
        key: "people",
        title: m.common_labels_people,
      },
      {
        detail: m.chat_import_read_scope_emoji_detail,
        icon: SmilePlus,
        key: "emoji",
        title: m.chat_import_custom_emoji_label,
      },
      {
        detail: m.chat_import_read_scope_bookmarks_detail,
        icon: Bookmark,
        key: "bookmarks",
        title: m.chat_import_read_scope_bookmarks_label,
      },
      {
        detail: m.chat_import_read_scope_messages_detail,
        icon: MessageSquare,
        key: "messages",
        title: m.chat_import_read_scope_messages_label,
      },
    ],
    title: m.chat_import_connect_title,
  },
};

interface PickerRow {
  name: () => string;
  description: () => string;
}

const PICKER_ROWS: Record<ChatArchiveProvider, PickerRow> = {
  discord: {
    description: m.chat_import_picker_discord_description,
    name: m.chat_import_picker_discord_name,
  },
  slack: {
    description: m.chat_import_picker_slack_description,
    name: m.chat_import_picker_slack_name,
  },
};

export const ImportStep = ({ steps, onContinue, onSkip }: SetupStepProps) => {
  const providers = importProviders();
  const [only] = providers;
  const single = providers.length === 1 ? only : undefined;
  const copy = single === undefined ? undefined : PROVIDER_COPY[single];

  const continueOnWeb = (path: string) => {
    void Linking.openURL(`${DASHBOARD_URL}${path}`).then(onContinue, captureException);
  };

  return (
    <OnboardingStepLayout
      underNativeHeader
      testID="onboardingImportStep"
      steps={steps}
      current="import"
      markProvider={single}
      title={copy ? copy.title() : m.chat_import_picker_title()}
      description={copy ? copy.description() : m.chat_import_picker_description()}
      primary={{
        label: m.mobile_onboarding_slack_open_web(),
        onPress: () => continueOnWeb(importStepPath(providers)),
      }}
      onSkip={onSkip}
    >
      {copy ? (
        <OnboardingSection title={copy.scopeHeading()} footer={copy.handoff()}>
          {copy.scopes.map((scope) => (
            <OnboardingRow
              key={scope.key}
              title={scope.title()}
              subtitle={scope.detail()}
              leading={<Icon icon={scope.icon} size={20} />}
            />
          ))}
        </OnboardingSection>
      ) : (
        <OnboardingSection footer={m.mobile_onboarding_import_handoff()}>
          {providers.map((provider) => (
            <OnboardingRow
              key={provider}
              title={PICKER_ROWS[provider].name()}
              subtitle={PICKER_ROWS[provider].description()}
              leading={<BrandLogo name={provider} size={20} />}
              onPress={() => continueOnWeb(importWizardPath(provider))}
            />
          ))}
        </OnboardingSection>
      )}
    </OnboardingStepLayout>
  );
};
