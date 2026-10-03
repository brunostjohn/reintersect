// i18n-ignore-file: storybook playground

import type { ConfirmSlackCirclesArgsSchema } from "@reintersect/zero/mutations";
import type { StoryZeroMutation } from "$lib/components/agents/storyZero";
import type { FakeBackend } from "./transport";
import type { FlowSpeed, SlackFailurePlan, SlackStage, SlackWorkspaceSeed } from "./types";
import { acmeArchive } from "./acmeArchiveFixtures";
import { ACME_WORKSPACE } from "./acmeFixtures";
import { httpRoutes } from "./httpHandlers";
import {
  connectionsRoute,
  domainJoinRoute,
  FAKE_OAUTH_ORIGIN,
  integrationsRoute,
  memberRoute,
  modelRoute,
  workspaceDomainRoute,
} from "./onboardingHandlers";
import { type OnboardingSeed, OnboardingWorld } from "./onboardingWorld.svelte";
import { Pace } from "./pace.svelte";
import { applyConfirmCircles, startCircleCreation } from "./slackCircles";
import { FAKE_UPLOAD_ORIGIN } from "./slackExportParts";
import { slackImportRoute } from "./slackImportHandlers";
import { seedSlackStage } from "./slackStages";
import { SlackWorker } from "./slackWorker";
import { SlackWorld } from "./slackWorld.svelte";
import { zeroViewFor } from "./zeroViews";

export const NO_FAILURES: SlackFailurePlan = {
  proposalFailures: 0,
  circlesFailures: 0,
  expireFirstHandoff: false,
  rejectExportName: null,
};

export interface FlowWorldOptions {
  readonly speed?: FlowSpeed;
  readonly seed?: SlackWorkspaceSeed;
  readonly failures?: SlackFailurePlan;
  readonly onboarding: OnboardingSeed;
  readonly stage?: SlackStage;
}

export class FlowWorld {
  readonly pace: Pace;
  readonly slack: SlackWorld;
  readonly onboarding: OnboardingWorld;
  readonly worker: SlackWorker;
  readonly viewFor: ReturnType<typeof zeroViewFor>;
  readonly backend: FakeBackend;

  toast = $state<{ readonly message: string; readonly at: number } | null>(null);

  constructor({
    speed = "realistic",
    seed = ACME_WORKSPACE,
    failures = NO_FAILURES,
    onboarding,
    stage = "connect",
  }: FlowWorldOptions) {
    this.pace = new Pace(speed);
    this.slack = new SlackWorld({ seed, failures, archive: acmeArchive(seed) });
    this.onboarding = new OnboardingWorld(onboarding);
    this.worker = new SlackWorker(this.slack, this.pace);
    this.viewFor = zeroViewFor(this);
    this.backend = {
      pace: this.pace,
      rpc: {
        "/rpc/slack-import": slackImportRoute(this),
        "/rpc/model": modelRoute(this),
        "/rpc/connections": connectionsRoute(this),
        "/rpc/integrations": integrationsRoute(this),
        "/rpc/member": memberRoute(this),
        "/rpc/workspace-domain": workspaceDomainRoute(this),
        "/rpc/domain-join": domainJoinRoute(this),
      },
      http: httpRoutes(this),
      uploads: {
        pace: this.pace,
        origin: FAKE_UPLOAD_ORIGIN,
        complete: (url) => {
          const partId = url.slice(FAKE_UPLOAD_ORIGIN.length + 1);

          if (!this.slack.uploadedParts.includes(partId)) this.slack.uploadedParts.push(partId);
        },
      },
      openTab: this.openTab,
    };
    seedSlackStage(this.slack, stage);
  }

  notify = (message: string) => {
    this.toast = { message, at: Date.now() };
  };

  openTab = (url: string) => {
    if (url.startsWith(`${FAKE_OAUTH_ORIGIN}/integrations/`)) {
      const provider = url.endsWith("Linear") ? "Linear" : "Github";

      this.notify(`Pretending to authorise ${provider} in a new tab`);
      this.pace.after(2200, () =>
        this.onboarding.integrations.push({
          id: this.slack.ids.make("integration"),
          provider,
          accountLabel: provider === "Github" ? "acme-inc" : "Acme",
        }),
      );
      return;
    }

    if (url.includes("/codex/")) {
      this.notify("Pretending you approved the code in a new tab");
      this.pace.after(2500, () => {
        this.onboarding.deviceAuthorized = true;
      });
      return;
    }

    if (url.includes("/claude/")) {
      this.notify("Pretending you signed in. Paste storybook-code#acme to finish");
      return;
    }

    this.notify(`Would open ${url} in a new tab`);
  };

  mutate = ({ mutatorName, args }: StoryZeroMutation) =>
    new Promise<void>((resolve, reject) => {
      this.pace.after(this.pace.latencyMs(), () => {
        try {
          if (mutatorName === "slackImport.confirmCircles") {
            applyConfirmCircles(this.slack, args as typeof ConfirmSlackCirclesArgsSchema.Encoded);
            startCircleCreation(this.slack, this.pace);
          }

          resolve();
        } catch (error) {
          reject(error);
        }
      });
    });

  jumpTo = (stage: SlackStage) => {
    this.pace.clear();
    seedSlackStage(this.slack, stage);
  };

  destroy = () => this.pace.clear();
}
