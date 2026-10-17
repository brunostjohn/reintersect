import type { ReintersectAppJsonObject, ReintersectAppManifest } from "@reintersect/api/apps";
import type {
  AppDistribution,
  AppHosting,
  AppInstallStatus,
} from "@reintersect/database/generatedClient";
import type { Option } from "effect";
import type { OrgAndMember } from "#middleware/org/definition";
import type { AppInstallKindSchema } from "./schemas";

export type AppInstallKindWire = typeof AppInstallKindSchema.Type;

export interface AppInstallLink {
  readonly clientId: string;
  readonly redirectUri: string;
  readonly codeChallenge: string;
  readonly codeChallengeMethod: string;
}

export interface LinkedApp {
  readonly id: string;
  readonly slug: string;
  readonly name: string;
  readonly description: string | null;
  readonly iconAssetId: string | null;
  readonly hosting: AppHosting;
  readonly distribution: AppDistribution;
  readonly organizationId: string;
  readonly ownerMemberId: string | null;
  readonly organization: { readonly name: string };
}

export interface LiveAppInstall {
  readonly id: string;
  readonly status: AppInstallStatus;
  readonly version: { readonly number: number };
}

export interface ConsentContext {
  readonly current: OrgAndMember;
  readonly manager: boolean;
}

export interface InstallTargetVersion {
  readonly id: string;
  readonly number: number;
  readonly accessDigest: string;
  readonly manifest: ReintersectAppManifest;
}

export interface ApplyInstallConsentOptions {
  readonly app: { readonly id: string; readonly name: string };
  readonly kind: AppInstallKindWire;
  readonly organizationId: string;
  readonly memberId: string;
  readonly version: InstallTargetVersion;
  readonly config: Option.Option<ReintersectAppJsonObject>;
}

export interface InstallApproval extends ApplyInstallConsentOptions {
  readonly app: LinkedApp;
}

export interface ConsentedInstall {
  readonly installId: string;
  readonly previouslyUninstalled: boolean;
  readonly replaced: Option.Option<LiveAppInstall>;
}

export interface IssueAuthorizationCodeOptions {
  readonly appId: string;
  readonly organizationId: string;
  readonly memberId: string;
  readonly installId: string;
  readonly redirectUri: string;
  readonly codeChallenge: string;
}

export interface AppInstallActorOptions {
  readonly installId: string;
  readonly displayName: string;
}
