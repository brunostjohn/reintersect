import type { DiscordFailurePlan } from "./discordFixtures";
import type { Pace } from "./pace.svelte";
import type { SlackWorker } from "./slackWorker";
import type { SlackWorld } from "./slackWorld.svelte";
import { Array, Option } from "effect";
import { discordChannelsInto, discordSnapshotInto, leaveServerInto } from "./discordTransitions";
import { finalizeInto, keptChannels, setMessageProgress, teamInfoInto } from "./slackTransitions";

const HISTORY_TICKS = 10;
const BOT_REMOVED_TICK = 4;
const FILE_TICKS = 6;
const TICK_MS = 500;

const ticks = (count: number) => Array.makeBy(count, (index) => (index + 1) / count);

export interface DiscordWorkerOptions {
  readonly slack: SlackWorld;
  readonly pace: Pace;
  readonly slackWorker: SlackWorker;
  readonly failures: DiscordFailurePlan;
}

export class DiscordWorker {
  readonly #slack: SlackWorld;
  readonly #pace: Pace;
  readonly #slackWorker: SlackWorker;
  readonly #failures: DiscordFailurePlan;

  #historyRun = 0;
  #botRemovals = 0;
  #markdownRejections = 0;

  constructor({ slack, pace, slackWorker, failures }: DiscordWorkerOptions) {
    this.#slack = slack;
    this.#pace = pace;
    this.#slackWorker = slackWorker;
    this.#failures = failures;
  }

  #humans = () => Array.filter(this.#slack.seed.people, (person) => !person.isBot).length;

  #readServer = (startMs: number) => {
    const slack = this.#slack;
    const { snapshotMs } = slack.seed;

    slack.patch({ snapshotStatus: "running" });
    this.#pace.after(startMs + snapshotMs / 2, () => discordChannelsInto(slack));
    this.#pace.after(startMs + snapshotMs, () => slack.patch({ personCount: this.#humans() }));
    this.#pace.after(startMs + snapshotMs + 300, () => {
      discordSnapshotInto(slack);
      if (slack.fields?.wizardStep === "connect") slack.patch({ wizardStep: "circles" });
      this.#slackWorker.startProposal();
    });
  };

  startSnapshot = () => {
    this.#slack.patch({ snapshotStatus: "queued" });
    this.#pace.after(300, () => this.#readServer(0));
  };

  inspectPart = (partId: string) => {
    const slack = this.#slack;

    this.#pace.after(400, () => slack.patchPart(partId, { status: "inspecting" }));
    this.#pace.after(1600, () => {
      if (Option.isNone(slack.findPart(partId))) return;

      if (this.#failures.markdownRenderedFirstExport && this.#markdownRejections === 0) {
        this.#markdownRejections += 1;
        slack.patchPart(partId, { status: "failed", failureCode: "exportMarkdownRendered" });
        slack.patch({
          status: "failed",
          failedStage: "export",
          failureCode: "exportMarkdownRendered",
        });
        return;
      }

      slack.patchPart(partId, {
        status: "inspected",
        inspectedAt: Date.now(),
        sourceWorkspaceId: slack.seed.teamId,
        channelCount: slack.seed.channels.length,
        newestMessageAt: Date.now() - 86_400_000,
      });

      const { fields } = slack;

      if (fields?.source === "export" && fields.snapshotStatus !== "completed") {
        teamInfoInto(slack);
        this.#readServer(0);
      }
      if (fields?.circlesConfirmedAt && fields.optionsConfirmedAt) this.startHistory();
    });
  };

  startHistory = () => {
    const slack = this.#slack;
    const total = keptChannels(slack).length;
    const run = this.#historyRun + 1;
    const live = () => run === this.#historyRun && slack.fields?.status === "active";

    this.#historyRun = run;
    slack.patch({ messagesStatus: "queued", historyChannelsTotal: total });

    this.#pace.after(400, () => {
      if (!live()) return;

      slack.patch({ messagesStatus: "running", messagesStartedAt: Date.now() });
      for (const part of slack.parts) {
        if (part.status === "inspected") Object.assign(part, { status: "importing" });
      }
    });

    for (const [index, fraction] of ticks(HISTORY_TICKS).entries()) {
      this.#pace.after(400 + TICK_MS * (index + 1), () => {
        if (!live()) return;
        if (index === BOT_REMOVED_TICK && this.#botLeavesNow()) return;

        setMessageProgress(slack, fraction);
        slack.patch({ historyChannelsDone: Math.round(total * fraction) });
      });
    }

    this.#pace.after(600 + TICK_MS * HISTORY_TICKS, () => {
      if (live()) this.#finishHistory();
    });
  };

  resumeAfterReconnect = () => {
    const stage = this.#slack.fields?.failedStage;

    this.#slack.patch({
      status: "active",
      failedStage: null,
      failureCode: null,
      botLeftAt: null,
      connectedAt: Date.now(),
    });

    if (stage === "messages") this.startHistory();
    else this.startSnapshot();
  };

  #botLeavesNow = () => {
    if (!this.#failures.botRemovedDuringHistory || this.#botRemovals > 0) return false;

    this.#botRemovals += 1;
    this.#slack.patch({
      status: "failed",
      failedStage: "messages",
      failureCode: "botRemoved",
      messagesStatus: "failed",
      botLeftAt: Date.now(),
    });

    return true;
  };

  #finishHistory = () => {
    const slack = this.#slack;

    for (const part of slack.parts) {
      if (part.status === "importing") {
        Object.assign(part, { status: "imported", importedAt: Date.now() });
      }
    }

    slack.patch({ messagesStatus: "completed" });

    for (const [index, group] of slack.groups.entries()) {
      this.#pace.after(500 + index * 160, () => {
        Object.assign(group, { promotionCompletedAt: Date.now() });
        slack.patch({
          conversationsPromoted: Math.round(
            (slack.seed.conversationsPromoted * (index + 1)) / slack.groups.length,
          ),
        });
      });
    }

    this.#pace.after(700 + slack.groups.length * 160, this.#startFiles);
  };

  #startFiles = () => {
    const slack = this.#slack;
    const total = slack.seed.filesTotal;
    const duration = TICK_MS * FILE_TICKS;

    slack.patch({ filesStatus: "running", filesTotal: total, filesNextRunAt: Date.now() });

    for (const [index, fraction] of ticks(FILE_TICKS).entries()) {
      this.#pace.after(TICK_MS * (index + 1), () =>
        slack.patch({
          filesDownloaded: Math.round(total * fraction),
          filesBytes: Math.round(total * fraction * 240_000),
        }),
      );
    }

    this.#pace.after(duration + 400, () => {
      slack.patch({ filesStatus: "completed" });
      this.#pace.after(600, () => {
        finalizeInto(slack);
        if (slack.fields?.source === "oauth") leaveServerInto(slack);
      });
    });
  };
}
