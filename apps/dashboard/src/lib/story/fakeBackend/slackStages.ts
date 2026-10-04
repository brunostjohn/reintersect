// i18n-ignore-file: storybook playground

import type { SlackWorld } from "./slackWorld.svelte";
import type { SlackStage } from "./types";
import { Array, Option } from "effect";
import { acceptProposal } from "./slackCircles";
import { confirmPartnersInto, offeredPartners } from "./slackPartners";
import { exportPartRow, newImportFields } from "./slackRows";
import {
  announceInto,
  confirmOptionsInto,
  connectTeam,
  finalizeInto,
  finishExtrasInto,
  invitePeopleInto,
  proposeInto,
  setMessageProgress,
  snapshotInto,
} from "./slackTransitions";

export const SLACK_STAGES: ReadonlyArray<SlackStage> = [
  "connect",
  "circles",
  "partners",
  "people",
  "announce",
  "extras",
  "export",
  "importing",
  "done",
];

const reached = (stage: SlackStage, target: SlackStage) =>
  SLACK_STAGES.indexOf(target) >= SLACK_STAGES.indexOf(stage);

const addInspectedPart = (slack: SlackWorld) => {
  const { importId } = slack;
  if (!importId) return;

  const id = slack.ids.make("part");

  slack.parts.push({
    ...exportPartRow({
      id,
      importId,
      fileName: "Acme Slack export Jun 22 2026 - Sep 20 2026.zip",
      sizeBytes: 48_213_504,
      createdAt: Date.now(),
    }),
    status: "inspected",
    uploadedAt: Date.now(),
    inspectedAt: Date.now(),
    channelCount: slack.seed.channels.length,
    dayFileCount: 1318,
  });
  slack.uploadedParts.push(id);
};

export const seedSlackStage = (slack: SlackWorld, stage: SlackStage) => {
  slack.reset();

  if (stage === "connect") return;

  slack.fields = newImportFields(slack.ids.make("slackimport"), "oauth");
  connectTeam(slack);
  snapshotInto(slack);
  proposeInto(slack);
  slack.patch({ wizardStep: "circles" });

  if (reached("partners", stage)) acceptProposal(slack);
  if (reached("people", stage)) {
    confirmPartnersInto(
      slack,
      Array.map(offeredPartners(slack), ({ id }) => id),
    );
  }
  if (reached("announce", stage)) {
    invitePeopleInto(
      slack,
      Array.map(slack.people, (person) => person.id),
    );
  }
  if (reached("extras", stage)) {
    const general = Array.findFirst(slack.channels, (channel) => channel.isGeneral);

    announceInto(slack, {
      channelIds: Option.match(general, { onNone: () => [], onSome: (channel) => [channel.id] }),
      partnerChannelIds: Array.filterMap(slack.channels, ({ id, reconnectAfterImport }) =>
        reconnectAfterImport ? Option.some(id) : Option.none(),
      ),
    });
  }
  if (reached("export", stage)) {
    confirmOptionsInto(slack, {
      windowDays: 90,
      includeBookmarks: true,
      includePins: true,
      includeEmoji: true,
      includeMemory: true,
    });
    finishExtrasInto(slack);
  }
  if (reached("importing", stage)) {
    addInspectedPart(slack);
    slack.patch({ messagesStatus: "running", messagesStartedAt: Date.now() });
    setMessageProgress(slack, 0.42);

    for (const part of slack.parts) Object.assign(part, { status: "importing" });
  }
  if (reached("done", stage)) {
    setMessageProgress(slack, 1);

    for (const part of slack.parts) Object.assign(part, { status: "imported" });
    for (const group of slack.groups) Object.assign(group, { promotionCompletedAt: Date.now() });

    slack.patch({
      messagesStatus: "completed",
      filesStatus: "completed",
      filesTotal: slack.seed.filesTotal,
      filesDownloaded: slack.seed.filesTotal,
      conversationsPromoted: slack.seed.conversationsPromoted,
    });
    finalizeInto(slack);
  }
};
