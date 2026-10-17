import type { ReintersectAppManifest } from "@reintersect/api/apps";
import type { AppHosting } from "@reintersect/database/generatedClient";
import type { Option } from "effect";

export type AppReleaseTarget = "preview" | "production";

export type AppVersionAuthor =
  | { readonly kind: "member"; readonly memberId: string; readonly userId: string }
  | { readonly kind: "agentBuilder"; readonly memberId: string; readonly userId: string }
  | {
      readonly kind: "githubOidc";
      readonly repository: string;
      readonly ref: string;
      readonly sha: string;
    };

export interface PublishableApp {
  readonly id: string;
  readonly slug: string;
  readonly organizationId: string;
  readonly hosting: AppHosting;
  readonly ownerMemberId: string | null;
}

export type HostedRuntimeApp = Pick<PublishableApp, "id" | "hosting">;

export interface AppVersionBundle {
  readonly sha: string;
  readonly compatDate: string;
}

export interface PublishAppVersionOptions {
  readonly app: PublishableApp;
  readonly manifest: ReintersectAppManifest;
  readonly target: AppReleaseTarget;
  readonly author: AppVersionAuthor;
  readonly bundle?: AppVersionBundle;
}

export interface AppInstallRollout {
  readonly updated: number;
  readonly awaitingReconsent: number;
}

export interface PublishedAppVersion {
  readonly id: string;
  readonly appId: string;
  readonly number: number;
  readonly status: "Preview" | "Published" | "Superseded";
  readonly manifestHash: string;
  readonly bundleSha: string | null;
  readonly createdAt: Date;
}

export interface AppIconChange {
  readonly appId: string;
  readonly iconAssetId: string;
  readonly previousImageKey: string | undefined;
}

export interface AppVersionPublication {
  readonly version: PublishedAppVersion;
  readonly created: boolean;
  readonly accessWidened: ReadonlyArray<string>;
  readonly rollout: AppInstallRollout;
  readonly reconsentRequired: boolean;
  readonly newDomainIds: ReadonlyArray<string>;
  readonly iconChange: Option.Option<AppIconChange>;
}

export interface AnnounceAppVersionOptions {
  readonly app: PublishableApp;
  readonly manifest: ReintersectAppManifest;
  readonly author: AppVersionAuthor;
  readonly target: AppReleaseTarget;
  readonly publication: AppVersionPublication;
}
