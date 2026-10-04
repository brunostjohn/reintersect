import type { SlackWorld } from "./slackWorld.svelte";
import { Array, HashSet, Option } from "effect";
import { postPartnerInvites } from "./slackPartners";
import { channelIdFor, channelRows, groupRow, personRows, sharedTeamRows } from "./slackRows";

export const connectTeam = (slack: SlackWorld) =>
  slack.patch({
    source: "oauth",
    sourceWorkspaceId: slack.seed.teamId,
    sourceWorkspaceName: slack.seed.teamName,
    connectedAt: Date.now(),
  });

export const teamInfoInto = (slack: SlackWorld) =>
  slack.patch({
    sourceWorkspaceId: slack.seed.teamId,
    sourceWorkspaceName: slack.seed.teamName,
    sourceWorkspaceDomain: slack.seed.teamDomain,
    sourceEmailDomain: slack.seed.emailDomain,
    sourceWorkspaceIconUrl: slack.seed.iconUrl,
  });

export const snapshotInto = (slack: SlackWorld) => {
  const { importId } = slack;
  if (!importId) return;

  slack.channels = channelRows(importId, slack.seed);
  slack.people = personRows(importId, slack.seed);
  slack.sharedTeams = sharedTeamRows(importId, slack.seed);
  teamInfoInto(slack);
  slack.patch({
    channelCount: slack.seed.channels.length,
    personCount: Array.filter(slack.seed.people, (person) => !person.isBot).length,
    customEmojiCount: slack.seed.customEmojiCount,
    detectedIntegrations: Array.map(slack.seed.detectedIntegrations, ({ slug, name, source }) => ({
      slug,
      name,
      source,
    })),
    snapshotStatus: "completed",
  });
};

export const proposeInto = (slack: SlackWorld) => {
  const { importId } = slack;
  if (!importId) return;

  const groups = Array.map(slack.seed.groups, (seed, position) =>
    groupRow({ id: slack.ids.make("group"), importId, seed, position }),
  );
  const groupIdByKey = new Map(
    Array.map(slack.seed.groups, (seed, index) => [seed.key, groups[index]?.id] as const),
  );

  slack.groups = groups;

  for (const seed of slack.seed.channels) {
    const channel = Array.findFirst(
      slack.channels,
      (candidate) => candidate.id === channelIdFor(importId, seed.name),
    );
    const siblings = Array.filter(slack.seed.channels, (other) => other.group === seed.group);
    const grouped = seed.group === null ? "skip" : "keep";

    Option.map(channel, (row) =>
      Object.assign(row, {
        groupId: seed.group ? (groupIdByKey.get(seed.group) ?? null) : null,
        decision: grouped === "keep" && siblings.length > 1 ? "merge" : grouped,
        skipReason: seed.skipReason,
      }),
    );
  }

  slack.patch({ proposalStatus: "completed" });
};

export const invitePeopleInto = (slack: SlackWorld, personIds: ReadonlyArray<string>) => {
  const selected = HashSet.fromIterable(personIds);
  const now = Date.now();
  const invitable = Array.filter(
    slack.people,
    (person) =>
      !(person.isBot || person.isDeleted) &&
      person.matchedMemberId === null &&
      person.inviteStatus !== "alreadyMember" &&
      person.inviteDecision !== "excluded" &&
      person.inviteStatus !== "invited",
  );
  const [unselected, chosen] = Array.partition(invitable, (person) =>
    HashSet.has(selected, person.id),
  );
  const invited = Array.filter(chosen, (person) => Boolean(person.contact?.email));

  for (const person of invited) {
    Object.assign(person, {
      inviteDecision: "invite",
      inviteStatus: "invited",
      invitationId: slack.ids.make("invite"),
      invitedAt: now,
    });
  }

  for (const person of unselected) {
    if (person.inviteDecision !== "existing") Object.assign(person, { inviteDecision: "skip" });
  }

  const invitedCount = Array.filter(slack.people, (person) => person.inviteStatus === "invited");
  const alreadyMembers = Array.filter(
    slack.people,
    (person) =>
      !person.isBot && (person.matchedMemberId !== null || person.inviteStatus === "alreadyMember"),
  );

  slack.patch({
    peopleConfirmedAt: now,
    invitedCount: invitedCount.length,
    ...(slack.fields?.wizardStep === "people" ? { wizardStep: "announce" as const } : {}),
  });

  return { invited: invited.length, alreadyMembers: alreadyMembers.length, failures: [] };
};

interface AnnounceChoice {
  readonly channelIds: ReadonlyArray<string>;
  readonly partnerChannelIds: ReadonlyArray<string>;
}

export const announceInto = (
  slack: SlackWorld,
  { channelIds, partnerChannelIds }: AnnounceChoice,
) => {
  const advance = slack.fields?.wizardStep === "announce" ? { wizardStep: "extras" as const } : {};
  const invites = postPartnerInvites(slack, partnerChannelIds);

  if (slack.fields?.announcedAt !== null) return invites;

  if (channelIds.length === 0) {
    slack.patch(advance);

    return invites;
  }

  const results = Array.map(Array.dedupe(channelIds), (channelId) => ({
    channelId,
    outcome: Array.some(slack.channels, (channel) => channel.id === channelId)
      ? ("posted" as const)
      : ("failed" as const),
  }));

  if (Array.some(results, ({ outcome }) => outcome === "posted")) {
    slack.patch({ announcedAt: Date.now(), ...advance });
  }

  return [...results, ...invites];
};

interface ImportOptionsChoice {
  readonly windowDays: 30 | 90;
  readonly includeBookmarks: boolean;
  readonly includePins: boolean;
  readonly includeEmoji: boolean;
  readonly includeMemory: boolean;
}

export const confirmOptionsInto = (slack: SlackWorld, options: ImportOptionsChoice) => {
  const connected = slack.fields?.connectedAt !== null && slack.fields?.source === "oauth";
  const wantsExtras =
    connected && (options.includeBookmarks || options.includePins || options.includeEmoji);

  slack.patch({
    ...options,
    optionsConfirmedAt: Date.now(),
    wizardStep: "export",
    extrasStatus: wantsExtras ? "queued" : "skipped",
  });

  return wantsExtras;
};

export const finishExtrasInto = (slack: SlackWorld) => {
  const { fields } = slack;
  if (fields === null) return;

  const emoji = fields.includeEmoji ? slack.seed.customEmojiCount : 0;

  slack.patch({
    extrasStatus: "completed",
    bookmarksImported: fields.includeBookmarks ? slack.seed.bookmarks : 0,
    customEmojiImported: Math.max(0, emoji - slack.seed.customEmojiSkipped),
    customEmojiSkipped: emoji > 0 ? slack.seed.customEmojiSkipped : 0,
  });
};

export const keptChannels = (slack: SlackWorld) =>
  Array.filter(
    slack.channels,
    (channel) => channel.decision !== "skip" && channel.groupId !== null,
  );

export const messageTarget = (slack: SlackWorld, channelName: string) =>
  Array.findFirst(slack.seed.channels, (seed) => seed.name === channelName).pipe(
    Option.map((seed) => seed.messages),
    Option.getOrElse(() => 0),
  );

export const setMessageProgress = (slack: SlackWorld, fraction: number) => {
  const kept = keptChannels(slack);
  const total = Array.reduce(kept, 0, (sum, channel) => sum + messageTarget(slack, channel.name));

  for (const channel of kept) {
    Object.assign(channel, {
      messagesImported: Math.round(messageTarget(slack, channel.name) * fraction),
    });
  }

  slack.patch({
    messagesImported: Math.round(total * fraction),
    threadsImported: Math.round(slack.seed.threadsTotal * fraction),
    repliesImported: Math.round(slack.seed.repliesTotal * fraction),
  });
};

export const finalizeInto = (slack: SlackWorld) =>
  slack.patch({
    status: "completed",
    wizardStep: "done",
    completedAt: Date.now(),
    activeOrganizationId: null,
    filesNextRunAt: null,
    filesEstimatedEndAt: null,
  });
