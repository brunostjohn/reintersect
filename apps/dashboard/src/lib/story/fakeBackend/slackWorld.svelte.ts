// i18n-ignore-file: storybook playground

import type { ArchiveMessage } from "$lib/components/slackArchive/archiveGrouping";
import type {
  SlackImportChannelRow,
  SlackImportExportPartRow,
  SlackImportPersonRow,
  SlackImportRow,
  SlackImportSharedTeamRow,
} from "$lib/components/slackImport/types";
import type {
  SlackFailurePlan,
  SlackGroupFields,
  SlackImportFields,
  SlackWorkspaceSeed,
  StoryCircle,
} from "./types";
import { Array, Option, Order } from "effect";
import { GENERAL_TEAM_ID, IdSource } from "./slackRows";

const GENERAL_CIRCLE: StoryCircle = {
  id: GENERAL_TEAM_ID,
  slug: "general",
  name: "General",
  emoji: "🌀",
};

const byName = Order.mapInput(Order.string, (channel: SlackImportChannelRow) => channel.name);

const byPosition = Order.mapInput(Order.number, (group: SlackGroupFields) => group.position);

const byCreatedAt = Order.mapInput(
  Order.number,
  (part: SlackImportExportPartRow) => part.createdAt,
);

const byDisplayName = Order.mapInput(
  Order.string,
  (person: SlackImportPersonRow) => person.displayName,
);

export interface SlackWorldOptions {
  readonly seed: SlackWorkspaceSeed;
  readonly failures: SlackFailurePlan;
  readonly archive: ReadonlyArray<ArchiveMessage>;
}

export class SlackWorld {
  readonly seed: SlackWorkspaceSeed;
  readonly failures: SlackFailurePlan;
  readonly ids = new IdSource();

  fields = $state<SlackImportFields | null>(null);
  channels = $state<SlackImportChannelRow[]>([]);
  groups = $state<SlackGroupFields[]>([]);
  parts = $state<SlackImportExportPartRow[]>([]);
  people = $state<SlackImportPersonRow[]>([]);
  sharedTeams = $state<SlackImportSharedTeamRow[]>([]);
  circles = $state<StoryCircle[]>([GENERAL_CIRCLE]);
  archive = $state.raw<ReadonlyArray<ArchiveMessage>>([]);
  uploadedParts = $state<string[]>([]);
  proposalRequestCount = $state(0);
  proposalFailuresLeft = $state(0);
  circlesFailuresLeft = $state(0);
  handoffsSeen = $state(0);

  readonly current = $derived.by((): SlackImportRow | null => {
    const { fields } = this;
    if (fields === null) return null;

    const channels = Array.sort(this.channels, byName);

    return {
      ...fields,
      groups: Array.map(Array.sort(this.groups, byPosition), (group) => ({
        ...group,
        channels: Array.filter(channels, (channel) => channel.groupId === group.id),
      })),
      channels,
      exportParts: Array.sort(this.parts, byCreatedAt),
      sharedTeams: this.sharedTeams,
    };
  });

  readonly visiblePeople = $derived(
    Array.sort(
      Array.filter(this.people, (person) => !(person.isBot || person.isDeleted)),
      byDisplayName,
    ),
  );

  constructor({ seed, failures, archive }: SlackWorldOptions) {
    this.seed = seed;
    this.failures = failures;
    this.archive = archive;
    this.proposalFailuresLeft = failures.proposalFailures;
    this.circlesFailuresLeft = failures.circlesFailures;
  }

  get importId() {
    return this.fields?.id;
  }

  patch = (patch: Partial<SlackImportFields>) => {
    if (this.fields === null) return;

    Object.assign(this.fields, patch, { updatedAt: Date.now() });
  };

  findPart = (partId: string) => Array.findFirst(this.parts, (part) => part.id === partId);

  patchPart = (partId: string, patch: Partial<SlackImportExportPartRow>) =>
    Option.map(this.findPart(partId), (part) => Object.assign(part, patch));

  circleBySlug = (slug: string) => Array.findFirst(this.circles, (circle) => circle.slug === slug);

  teamIdForChannel = (channel: SlackImportChannelRow) =>
    Array.findFirst(this.groups, (group) => group.id === channel.groupId).pipe(
      Option.flatMapNullable((group) => (group.confirmed ? group.teamId : null)),
    );

  reset = () => {
    this.fields = null;
    this.channels = [];
    this.groups = [];
    this.parts = [];
    this.people = [];
    this.sharedTeams = [];
    this.circles = [GENERAL_CIRCLE];
    this.uploadedParts = [];
    this.proposalRequestCount = 0;
    this.proposalFailuresLeft = this.failures.proposalFailures;
    this.circlesFailuresLeft = this.failures.circlesFailures;
    this.handoffsSeen = 0;
  };
}
