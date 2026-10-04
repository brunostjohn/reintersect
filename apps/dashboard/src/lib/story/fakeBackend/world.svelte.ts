// i18n-ignore-file: storybook playground

import type { ConfirmSlackCirclesArgsSchema } from "@reintersect/zero/mutations";
import type { StoryZeroMutation } from "$lib/components/agents/storyZero";
import type { ChatImportProvider } from "$lib/components/chatImport/types";
import type { FakeBackend } from "./transport";
import type { FlowSpeed, SlackFailurePlan, SlackStage, SlackWorkspaceSeed } from "./types";
import { acmeArchive } from "./acmeArchiveFixtures";
import { ACME_WORKSPACE } from "./acmeFixtures";
import { chatImportRoute } from "./chatImportHandlers";
import { type DiscordFailurePlan, LUMEN_SERVER, NO_DISCORD_FAILURES } from "./discordFixtures";
import { withDiscordImport } from "./discordHandlers";
import { seedDiscordStage } from "./discordStages";
import { DiscordWorker } from "./discordWorker";
import { withDiscordViews } from "./discordZeroViews";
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
  readonly provider?: ChatImportProvider;
  readonly seed?: SlackWorkspaceSeed;
  readonly failures?: SlackFailurePlan;
  readonly discordFailures?: DiscordFailurePlan;
  readonly onboarding: OnboardingSeed;
  readonly stage?: SlackStage;
}

export class FlowWorld {
  readonly pace: Pace;
  readonly slack: SlackWorld;
  readonly onboarding: OnboardingWorld;
  readonly worker: SlackWorker;
  readonly discord: DiscordWorker;
  readonly provider: ChatImportProvider;
  readonly viewFor: ReturnType<typeof zeroViewFor>;
  readonly backend: FakeBackend;

  toast = $state<{ readonly message: string; readonly at: number } | null>(null);

  constructor({
    speed = "realistic",
    provider = "slack",
    seed = provider === "discord" ? LUMEN_SERVER : ACME_WORKSPACE,
    failures = NO_FAILURES,
    discordFailures = NO_DISCORD_FAILURES,
    onboarding,
    stage = "connect",
  }: FlowWorldOptions) {
    this.pace = new Pace(speed);
    this.provider = provider;
    this.slack = new SlackWorld({ seed, failures, archive: acmeArchive(seed) });
    this.onboarding = new OnboardingWorld(onboarding);
    this.worker = new SlackWorker(this.slack, this.pace);
    this.discord = new DiscordWorker({
      slack: this.slack,
      pace: this.pace,
      slackWorker: this.worker,
      failures: discordFailures,
    });
    this.viewFor = withDiscordViews(this, zeroViewFor(this));
    this.backend = {
      pace: this.pace,
      rpc: {
        "/rpc/chat-import": withDiscordImport(this, chatImportRoute(this)),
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
    this.#seedStage(stage);
  }

  #seedStage = (stage: SlackStage) =>
    this.provider === "discord"
      ? seedDiscordStage(this.slack, stage)
      : seedSlackStage(this.slack, stage);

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
          if (mutatorName === "chatImport.confirmCircles") {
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
    this.#seedStage(stage);
  };

  destroy = () => this.pace.clear();
}
