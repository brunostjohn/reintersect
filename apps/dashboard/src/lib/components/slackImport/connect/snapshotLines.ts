import type { LineStatus } from "$lib/components/slackImport/StatusLine.svelte";
import type { ConnectView } from "$lib/components/slackImport/types";
import { m } from "@reintersect/copy/messages";
import { Array } from "effect";

export type SnapshotLineKey = "channels" | "people" | "activity" | "circles";

export interface SnapshotLine {
  readonly key: SnapshotLineKey;
  readonly status: LineStatus;
  readonly text: string;
}

export type SnapshotProgress = Pick<
  Extract<ConnectView, { kind: "working" }>,
  "channelCount" | "personCount" | "proposalStatus" | "source" | "activitySwept"
>;

const PROPOSING_STATUSES: ReadonlyArray<SnapshotProgress["proposalStatus"]> = ["queued", "running"];

const activityLine = ({
  channelCount,
  personCount,
  proposalStatus,
  activitySwept,
}: SnapshotProgress): SnapshotLine => {
  if (activitySwept || proposalStatus !== "idle") {
    return { key: "activity", status: "done", text: m.slack_import_snapshot_activity_checked() };
  }
  if (channelCount > 0 && personCount > 0) {
    return {
      key: "activity",
      status: "pending",
      text: m.slack_import_snapshot_activity_checking(),
    };
  }

  return { key: "activity", status: "todo", text: m.slack_import_snapshot_activity_waiting() };
};

const circlesLine = ({ channelCount, proposalStatus }: SnapshotProgress): SnapshotLine => {
  if (proposalStatus === "completed") {
    return { key: "circles", status: "done", text: m.slack_import_snapshot_circles_ready() };
  }
  if (Array.contains(PROPOSING_STATUSES, proposalStatus)) {
    return {
      key: "circles",
      status: "pending",
      text: m.slack_import_circles_grouping({ count: channelCount }),
    };
  }

  return { key: "circles", status: "todo", text: m.slack_import_snapshot_circles_waiting() };
};

export const snapshotLines = (progress: SnapshotProgress): ReadonlyArray<SnapshotLine> => [
  progress.channelCount > 0
    ? {
        key: "channels",
        status: "done",
        text: m.slack_import_count_channels({ count: progress.channelCount }),
      }
    : { key: "channels", status: "pending", text: m.slack_import_snapshot_reading_channels() },
  progress.personCount > 0
    ? {
        key: "people",
        status: "done",
        text: m.slack_import_count_people({ count: progress.personCount }),
      }
    : { key: "people", status: "pending", text: m.slack_import_snapshot_reading_people() },
  ...(progress.source === "oauth" ? [activityLine(progress)] : []),
  circlesLine(progress),
];
