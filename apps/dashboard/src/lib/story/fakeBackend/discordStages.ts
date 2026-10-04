// i18n-ignore-file: storybook playground

import type { SlackWorld } from "./slackWorld.svelte";
import type { SlackStage } from "./types";
import { Array, Option } from "effect";
import {
  allowPeopleInto,
  announcementPermalink,
  connectServer,
  discordSnapshotInto,
  leaveServerInto,
} from "./discordTransitions";
import { acceptProposal } from "./slackCircles";
import { newImportFields } from "./slackRows";
import { SLACK_STAGES } from "./slackStages";
import {
  confirmOptionsInto,
  finalizeInto,
  finishExtrasInto,
  keptChannels,
  proposeInto,
  setMessageProgress,
} from "./slackTransitions";

const reached = (stage: SlackStage, target: SlackStage) =>
  SLACK_STAGES.indexOf(target) >= SLACK_STAGES.indexOf(stage);

const announceInGeneral = (slack: SlackWorld) =>
  Option.map(
    Array.findFirst(slack.channels, (channel) => channel.isGeneral),
    (general) =>
      slack.patch({
        announcedAt: Date.now(),
        announcementPermalink: announcementPermalink(slack, general.sourceChannelId),
        wizardStep: "extras",
      }),
  );

const historyProgress = (slack: SlackWorld, fraction: number) => {
  const total = keptChannels(slack).length;

  setMessageProgress(slack, fraction);
  slack.patch({ historyChannelsTotal: total, historyChannelsDone: Math.round(total * fraction) });
};

export const seedDiscordStage = (slack: SlackWorld, stage: SlackStage) => {
  slack.reset();

  if (stage === "connect") return;

  slack.fields = {
    ...newImportFields(slack.ids.make("discordimport"), "oauth"),
    provider: "discord",
  };
  connectServer(slack);
  discordSnapshotInto(slack);
  proposeInto(slack);
  slack.patch({ wizardStep: "circles" });

  if (reached("people", stage)) acceptProposal(slack);
  if (reached("announce", stage)) {
    allowPeopleInto(slack, {
      allowPersonIds: Array.map(slack.visiblePeople, (person) => person.id),
      emails: [],
    });
  }
  if (reached("extras", stage)) announceInGeneral(slack);
  if (reached("export", stage)) {
    confirmOptionsInto(slack, {
      windowDays: 90,
      includeBookmarks: false,
      includePins: false,
      includeEmoji: true,
      includeMemory: true,
    });
    finishExtrasInto(slack);
  }
  if (reached("importing", stage)) {
    slack.patch({ messagesStatus: "running", messagesStartedAt: Date.now() });
    historyProgress(slack, 0.42);
  }
  if (reached("done", stage)) {
    historyProgress(slack, 1);

    for (const group of slack.groups) Object.assign(group, { promotionCompletedAt: Date.now() });

    slack.patch({
      messagesStatus: "completed",
      filesStatus: "completed",
      filesTotal: slack.seed.filesTotal,
      filesDownloaded: slack.seed.filesTotal,
      conversationsPromoted: slack.seed.conversationsPromoted,
    });
    finalizeInto(slack);
    leaveServerInto(slack);
  }
};
