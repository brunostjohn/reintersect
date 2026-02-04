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
  profilePicture: string;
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

type FeaturebaseErrCallback = (err?: Error) => void;

declare global {
  var RE_IN_DESKTOP_ENV: string;
  var reiDesktop: {
    onRequestNavigate: (callback: (url: string) => void) => () => void;
  };
  function Featurebase(
    type: "identify",
    option?: FeaturebaseIdentifyOption,
    errCallback?: FeaturebaseErrCallback,
  ): void;
  function Featurebase(
    type: "init_changelog_widget",
    option?: FeaturebaseInitChangelogWidgetOption,
    errCallback?: FeaturebaseErrCallback,
  ): void;

  namespace App {
    // interface Error {}
    // interface Locals {}
    // interface PageData {}
    interface PageState {
      email?: string;
      inviteId?: string;
      focusReply?: boolean;
      acceptedInvite?: { organizationId: string };
      settingsReturnMeToUrl?: string;
    }
    // interface Platform {}
  }
}

export {};
