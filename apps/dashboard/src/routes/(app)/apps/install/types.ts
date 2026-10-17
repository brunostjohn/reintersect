import type {
  AppDirectInstallRequestSchema,
  AppInstallConfigIssueSchema,
  AppInstallKindSchema,
  AppInstallLinkInvalidReason,
  AppInstallRequestSchema,
  AppNotInstallableReason,
  AppReconsentRequestSchema,
} from "@reintersect/backend/client";

export type AppInstallRequest = typeof AppInstallRequestSchema.Type;

export type AppInstallConsentRequest = typeof AppDirectInstallRequestSchema.Type;

export type AppReconsentRequest = typeof AppReconsentRequestSchema.Type;

export type AppConsentApp = AppInstallRequest["app"];

export type AppInstallKind = typeof AppInstallKindSchema.Type;

export type ConfigIssue = typeof AppInstallConfigIssueSchema.Type;

export type ConfigIssueProblem = ConfigIssue["problem"];

export type InstallLinkProblem = typeof AppInstallLinkInvalidReason.Type | "incomplete";

export type NotInstallableReason = typeof AppNotInstallableReason.Type;

export type ConsentPending = "approve" | "decline";

export interface InstallLink {
  readonly clientId: string;
  readonly redirectUri: string;
  readonly codeChallenge: string;
  readonly codeChallengeMethod: string;
  readonly state?: string | undefined;
}

export type InstallTarget =
  | { readonly _tag: "install"; readonly link: InstallLink }
  | { readonly _tag: "reconsent"; readonly installId: string }
  | { readonly _tag: "publish"; readonly requestId: string }
  | { readonly _tag: "direct"; readonly appId: string }
  | { readonly _tag: "invalid" };

export interface ConsentWorkspace {
  readonly id: string;
  readonly name: string;
  readonly logo: string | null;
  readonly imageTransformedAt: number | null;
}

export type InstallView =
  | { readonly _tag: "loading" }
  | { readonly _tag: "failed" }
  | { readonly _tag: "invalid"; readonly problem: InstallLinkProblem }
  | {
      readonly _tag: "notInstallable";
      readonly reason: NotInstallableReason;
      readonly origin: string | undefined;
    }
  | { readonly _tag: "unavailable" }
  | { readonly _tag: "leaving"; readonly origin: string }
  | { readonly _tag: "ready"; readonly request: AppInstallRequest };

export type DirectInstallView =
  | { readonly _tag: "loading" }
  | { readonly _tag: "failed" }
  | { readonly _tag: "notFound" }
  | { readonly _tag: "notInstallable"; readonly reason: NotInstallableReason }
  | { readonly _tag: "unavailable" }
  | { readonly _tag: "ready"; readonly request: AppInstallConsentRequest };

export type ReconsentView =
  | { readonly _tag: "loading" }
  | { readonly _tag: "failed" }
  | { readonly _tag: "notFound" }
  | { readonly _tag: "upToDate" }
  | { readonly _tag: "notInstallable"; readonly reason: NotInstallableReason }
  | { readonly _tag: "unavailable" }
  | { readonly _tag: "ready"; readonly request: AppReconsentRequest };

export type ConfigPrimitive = string | number | boolean | null;

export type ConfigObject = Readonly<Record<string, ConfigPrimitive>>;

export interface ConfigProblems {
  readonly fields: Readonly<Record<string, ConfigIssueProblem>>;
  readonly form: ReadonlyArray<ConfigIssueProblem>;
}
