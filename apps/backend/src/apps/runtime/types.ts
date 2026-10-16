import type {
  AppCreatedVia,
  AppHostedDeployment,
  AppHostedDeploySource,
  AppHostedDeployTarget,
} from "@reintersect/effect/services";
import type { AppInstallRollout } from "#apps/registry/types";

export interface AppRuntimeActor {
  readonly memberId: string;
}

export interface CaptureAppHostedDeployedOptions {
  readonly versionId: string;
  readonly target: AppHostedDeployTarget;
  readonly source: AppHostedDeploySource;
  readonly actor?: AppRuntimeActor;
  readonly createdVia: AppCreatedVia;
}

export interface RollbackHostedAppOptions {
  readonly appId: string;
  readonly versionId: string;
  readonly actor: AppRuntimeActor;
}

export interface HostedRollback {
  readonly deployment: AppHostedDeployment;
  readonly rollout: AppInstallRollout;
}
