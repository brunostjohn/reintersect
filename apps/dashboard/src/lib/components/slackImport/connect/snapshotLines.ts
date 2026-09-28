import type { LineStatus } from "$lib/components/slackImport/StatusLine.svelte";
import type { ConnectView } from "$lib/components/slackImport/types";
import { m } from "@reintersect/copy/messages";
import { Array } from "effect";

export type SnapshotLineKey = "channels" | "people" | "circles";

export interface SnapshotLine {
  readonly key: SnapshotLineKey;
  readonly status: LineStatus;
  readonly text: string;
}

export type SnapshotProgress = Pick<
  Extract<ConnectView, { kind: "working" }>,
  "channelCount" | "personCount" | "proposalStatus"
>;

const PROPOSING_STATUSES: ReadonlyArray<SnapshotProgress["proposalStatus"]> = ["queued", "running"];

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
  circlesLine(progress),
];
