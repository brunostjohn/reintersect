/// <reference types="vite-plugin-pwa/info" />
/// <reference types="vite-plugin-pwa/svelte" />
import "vite-plugin-pwa/pwa-assets";

// See https://svelte.dev/docs/kit/types#app.d.ts
// for information about these interfaces
interface FeaturebaseCompany {
  id: string;
  name: string;
  monthlySpend?: number;
  createdAt?: string;
  customFields?: Record<string, string>;
}

interface FeaturebaseIdentifyOption {
  organization: string;
  email: string;
  name: string;
  userId: string;
  jwtToken: string;
  userHash: string;
  profilePicture?: string;
  customFields?: Record<string, string>;
  companies?: FeaturebaseCompany[];
}

interface FeaturebaseInitChangelogWidgetOption {
  organization: string;
  dropdown: {
    enabled: boolean;
    placement: "right" | "left";
  };
  popup: {
    enabled: boolean;
    usersName: string;
    autoOpenForNewUpdates: boolean;
  };
  theme: "light" | "dark";
  locale: "en";
}

type FeaturebaseType = "identify" | "init_changelog_widget";

type FeaturebaseOptionsByType = {
  identify: FeaturebaseIdentifyOption;
  init_changelog_widget: FeaturebaseInitChangelogWidgetOption;
};

type FeaturebaseErrCallback = (err?: Error) => void;

declare global {
  function Featurebase(
    type: FeaturebaseType,
    option?: FeaturebaseOptionsByType[FeaturebaseType],
    errCallback?: FeaturebaseErrCallback,
  ): void;

  namespace App {
    // interface Error {}
    // interface Locals {}
    // interface PageData {}
    interface PageState {
      alreadyOnWaitlist?: boolean;
      fromGoogle?: boolean;
      invitationExists?: boolean;
      email?: string;
      inviteId?: string;
      continueTo?: string;
      connectInvite?: string;
      domainWorkspace?: {
        id: string;
        name: string;
        logo: string | null;
        imageTransformedAt: number | null;
        memberCount: number;
      };
      focusReply?: boolean;
      settingsReturnMeToUrl?: string;
      settingsHistoryBackTo?: string;
      activeAgentConversationId?: string;
      callEntry?: import("$lib/components/calls/callRecord").CallEntryState;
    }
    // interface Platform {}
  }
}
