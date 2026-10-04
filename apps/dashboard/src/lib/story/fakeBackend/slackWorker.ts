import type { Pace } from "./pace.svelte";
import type { SlackWorld } from "./slackWorld.svelte";
import { Array, Option } from "effect";
import {
  finalizeInto,
  finishExtrasInto,
  proposeInto,
  setMessageProgress,
  snapshotInto,
  teamInfoInto,
} from "./slackTransitions";

const TEAM_INFO_MS = 200;
const MESSAGE_TICKS = 12;
const FILE_TICKS = 8;
const TICK_MS = 500;

const ticks = (count: number) => Array.makeBy(count, (index) => (index + 1) / count);

export class SlackWorker {
  readonly #slack: SlackWorld;
  readonly #pace: Pace;

  constructor(slack: SlackWorld, pace: Pace) {
    this.#slack = slack;
    this.#pace = pace;
  }

  startSnapshot = () => {
    const slack = this.#slack;
    const { seed } = slack;
    const humans = Array.filter(seed.people, (person) => !person.isBot).length;

    slack.patch({ snapshotStatus: "queued" });
    this.#pace.after(300, () => slack.patch({ snapshotStatus: "running" }));
    this.#pace.after(300 + TEAM_INFO_MS, () => teamInfoInto(slack));
    this.#pace.after(300 + seed.snapshotMs / 2, () =>
      slack.patch({ channelCount: seed.channels.length }),
    );
    this.#pace.after(300 + seed.snapshotMs, () => slack.patch({ personCount: humans }));
    this.#pace.after(600 + seed.snapshotMs, () => {
      snapshotInto(slack);
      this.startProposal();
    });
  };

  startProposal = () => {
    const slack = this.#slack;

    slack.patch({ proposalStatus: "queued" });
    this.#pace.after(300, () => slack.patch({ proposalStatus: "running" }));
    this.#pace.after(300 + slack.seed.proposalMs, () => {
      if (slack.proposalFailuresLeft > 0) {
        slack.proposalFailuresLeft -= 1;
        slack.patch({ proposalStatus: "failed" });
        return;
      }

      proposeInto(slack);
    });
  };

  startExtras = () => {
    const slack = this.#slack;

    this.#pace.after(500, () => slack.patch({ extrasStatus: "running" }));
    this.#pace.after(3000, () => finishExtrasInto(slack));
  };

  inspectPart = (partId: string) => {
    const slack = this.#slack;
    const rejects = slack.failures.rejectExportName;

    this.#pace.after(400, () => slack.patchPart(partId, { status: "inspecting" }));
    this.#pace.after(1900, () => {
      const part = slack.findPart(partId);
      if (Option.isNone(part)) return;

      if (rejects?.test(part.value.fileName)) {
        slack.patchPart(partId, { status: "failed", failureCode: "exportInvalid" });
        return;
      }

      slack.patchPart(partId, {
        status: "inspected",
        inspectedAt: Date.now(),
        sourceWorkspaceId: slack.seed.teamId,
        channelCount: slack.seed.channels.length,
        dayFileCount: 1318,
        newestMessageAt: Date.now() - 86_400_000,
      });
      this.#completeExportSnapshot();

      const { fields } = slack;
      if (fields?.circlesConfirmedAt && fields.optionsConfirmedAt) this.startMessages();
    });
  };

  #completeExportSnapshot = () => {
    const slack = this.#slack;
    const { fields } = slack;

    if (fields?.source !== "export" || fields.snapshotStatus === "completed") return;

    snapshotInto(slack);
    slack.patch({ wizardStep: fields.wizardStep === "connect" ? "circles" : fields.wizardStep });
    this.startProposal();
  };

  startMessages = () => {
    const slack = this.#slack;
    const inspected = Array.filter(slack.parts, (part) => part.status === "inspected");

    if (inspected.length === 0 || slack.fields?.messagesStatus === "running") return;

    slack.patch({ messagesStatus: "queued" });
    this.#pace.after(400, () => {
      slack.patch({ messagesStatus: "running", messagesStartedAt: Date.now() });

      for (const part of inspected) slack.patchPart(part.id, { status: "importing" });
    });

    for (const [index, fraction] of ticks(MESSAGE_TICKS).entries()) {
      this.#pace.after(400 + TICK_MS * (index + 1), () => setMessageProgress(slack, fraction));
    }

    this.#pace.after(600 + TICK_MS * MESSAGE_TICKS, this.#finishMessages);
  };

  #finishMessages = () => {
    const slack = this.#slack;
    const exportSource = slack.fields?.source === "export";

    for (const part of slack.parts) {
      if (part.status === "importing") {
        slack.patchPart(part.id, { status: "imported", importedAt: Date.now() });
      }
    }

    slack.patch({
      messagesStatus: "completed",
      dmConversationsImported: exportSource ? 6 : 0,
      dmMessagesImported: exportSource ? 212 : 0,
      groupDmCount: exportSource ? 3 : 0,
    });

    for (const [index, group] of slack.groups.entries()) {
      this.#pace.after(700 + index * 180, () => {
        Object.assign(group, { promotionCompletedAt: Date.now() });
        slack.patch({
          conversationsPromoted: Math.round(
            (slack.seed.conversationsPromoted * (index + 1)) / slack.groups.length,
          ),
        });
      });
    }

    this.#pace.after(900 + slack.groups.length * 180, this.#startFiles);
  };

  #startFiles = () => {
    const slack = this.#slack;
    const total = slack.seed.filesTotal;
    const duration = TICK_MS * FILE_TICKS;

    slack.patch({
      filesStatus: "running",
      filesTotal: total,
      filesNextRunAt: Date.now(),
      filesEstimatedEndAt: Date.now() + Math.max(this.#pace.scale(duration), 4 * 60_000),
    });

    for (const [index, fraction] of ticks(FILE_TICKS).entries()) {
      this.#pace.after(TICK_MS * (index + 1), () =>
        slack.patch({
          filesDownloaded: Math.round(total * fraction),
          filesBytes: Math.round(total * fraction * 380_000),
        }),
      );
    }

    this.#pace.after(duration + 400, () => {
      slack.patch({ filesStatus: "completed" });
      this.#pace.after(600, () => finalizeInto(slack));
    });
  };
}
