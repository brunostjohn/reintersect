import type { ConfigContext } from "expo/config";

interface Variant {
  bundleIdentifier: string;
  associatedDomains: string[];
  icon?: string;
  infoPlist?: Record<string, string>;
}

const VARIANTS: Record<string, Variant> = {
  production: {
    bundleIdentifier: "com.reintersect.mobile",
    associatedDomains: ["applinks:app.reintersect.com"],
  },
  staging: {
    bundleIdentifier: "com.reintersect.mobile.staging",
    associatedDomains: ["applinks:dev.dashboard-internal.corp.reintersect.com"],
    icon: "./assets/images/icon-staging.png",
    infoPlist: { CFBundleDisplayName: "Staging" },
  },
};

export default ({ config }: ConfigContext) => {
  // biome-ignore lint/suspicious/noUndeclaredEnvVars: set by eas.json build profiles in the release workflows, never by a turbo task.
  const variantName = process.env.APP_VARIANT;
  if (variantName === undefined) return config;

  const variant = VARIANTS[variantName];
  if (variant === undefined) throw new Error(`Unknown APP_VARIANT "${variantName}".`);

  return {
    ...config,
    scheme: variant.bundleIdentifier,
    ios: {
      ...config.ios,
      bundleIdentifier: variant.bundleIdentifier,
      // biome-ignore lint/suspicious/noUndeclaredEnvVars: reserved through asc by eas-build.yml before prebuild.
      buildNumber: process.env.IOS_BUILD_NUMBER,
      associatedDomains: variant.associatedDomains,
      icon: variant.icon ?? config.ios?.icon,
      infoPlist: { ...config.ios?.infoPlist, ...variant.infoPlist },
    },
    updates: { ...config.updates, requestHeaders: { "expo-channel-name": variantName } },
  };
};
