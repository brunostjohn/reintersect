// i18n-ignore-file: storybook playground

import type { ArchiveMessage } from "$lib/components/chatArchive/archiveGrouping";
import type {
  ChatImportChannelRow,
  ChatImportExportPartRow,
  ChatImportPersonRow,
  ChatImportRow,
  ChatImportSharedTeamRow,
} from "$lib/components/chatImport/types";
import type {
  ChatImportFields,
  SlackFailurePlan,
  SlackGroupFields,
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

const byName = Order.mapInput(Order.string, (channel: ChatImportChannelRow) => channel.name);

const byPosition = Order.mapInput(Order.number, (group: SlackGroupFields) => group.position);

const byCreatedAt = Order.mapInput(Order.number, (part: ChatImportExportPartRow) => part.createdAt);

const byDisplayName = Order.mapInput(
  Order.string,
  (person: ChatImportPersonRow) => person.displayName,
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

  fields = $state<ChatImportFields | null>(null);
  channels = $state<ChatImportChannelRow[]>([]);
  groups = $state<SlackGroupFields[]>([]);
  parts = $state<ChatImportExportPartRow[]>([]);
  people = $state<ChatImportPersonRow[]>([]);
  sharedTeams = $state<ChatImportSharedTeamRow[]>([]);
  circles = $state<StoryCircle[]>([GENERAL_CIRCLE]);
  archive = $state.raw<ReadonlyArray<ArchiveMessage>>([]);
  uploadedParts = $state<string[]>([]);
  proposalRequestCount = $state(0);
  proposalFailuresLeft = $state(0);
  circlesFailuresLeft = $state(0);
  handoffsSeen = $state(0);

  readonly current = $derived.by((): ChatImportRow | null => {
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

  patch = (patch: Partial<ChatImportFields>) => {
    if (this.fields === null) return;

    Object.assign(this.fields, patch, { updatedAt: Date.now() });
  };

  findPart = (partId: string) => Array.findFirst(this.parts, (part) => part.id === partId);

  patchPart = (partId: string, patch: Partial<ChatImportExportPartRow>) =>
    Option.map(this.findPart(partId), (part) => Object.assign(part, patch));

  circleBySlug = (slug: string) => Array.findFirst(this.circles, (circle) => circle.slug === slug);

  teamIdForChannel = (channel: ChatImportChannelRow) =>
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
