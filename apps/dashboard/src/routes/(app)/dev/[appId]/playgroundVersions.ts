import type { AppMember, AppVersion } from "$lib/components/ui/settings/parts/apps/types";
import { m } from "@reintersect/copy/messages";
import { Array } from "effect";
import {
  githubSource,
  memberName,
  VERSION_STATUS_LABELS,
} from "$lib/components/ui/settings/parts/apps/appLabels";

export interface PlaygroundCurrentVersion {
  readonly id: string;
  readonly number: number;
}

export interface PlaygroundVersionOption {
  readonly id: string;
  readonly number: number;
  readonly label: string;
  readonly source: string;
}

interface PlaygroundVersionOptionsOptions {
  readonly versions: ReadonlyArray<AppVersion>;
  readonly members: ReadonlyMap<string, AppMember>;
  readonly currentVersionId: string | undefined;
}

const RUNNABLE_STATUSES: ReadonlyArray<AppVersion["status"]> = ["Preview", "Published"];

export const playgroundVersionOptions = ({
  versions,
  members,
  currentVersionId,
}: PlaygroundVersionOptionsOptions) =>
  Array.map(
    Array.filter(
      versions,
      ({ id, status }) => id === currentVersionId || Array.contains(RUNNABLE_STATUSES, status),
    ),
    (version): PlaygroundVersionOption => ({
      id: version.id,
      number: version.number,
      label: m.apps_playground_version_option({
        number: version.number,
        status: VERSION_STATUS_LABELS[version.status](),
      }),
      source:
        version.createdVia === "GithubOidc"
          ? githubSource(version)
          : m.apps_versions_by({ name: memberName(members, version.createdByMemberId) }),
    }),
  );
