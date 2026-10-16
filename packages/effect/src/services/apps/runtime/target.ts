import type { AppRuntimeKillTarget, AppScriptTagsOptions } from "./types";

export const appScriptTags = ({ appId, organizationId, versionId }: AppScriptTagsOptions) => [
  `app-${appId}`,
  `ws-${organizationId}`,
  `version-${versionId}`,
];

export const appKillTag = (target: AppRuntimeKillTarget) =>
  "appId" in target ? `app-${target.appId}` : `ws-${target.organizationId}`;

export const appBundleKey = (sha: string) => `${sha}.mjs`;
