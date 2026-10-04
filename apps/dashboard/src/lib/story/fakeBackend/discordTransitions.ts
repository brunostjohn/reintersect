// i18n-ignore-file: storybook playground

import type { SlackWorld } from "./slackWorld.svelte";
import { Array, HashMap, HashSet, Option } from "effect";
import { LUMEN_CHANNEL_DETAILS, LUMEN_USERNAMES } from "./discordFixtures";
import { channelRows, personIdFor } from "./slackRows";
import { snapshotInto } from "./slackTransitions";

export const DISCORD_JOIN_ORIGIN = "https://app.reintersect.com/auth/join";

const STORY_JOIN_TOKEN = "storyjoinlumenlabs";

export const discordJoinUrl = (token: string) => `${DISCORD_JOIN_ORIGIN}/${token}`;

export const connectServer = (slack: SlackWorld) =>
  slack.patch({
    provider: "discord",
    source: "oauth",
    sourceWorkspaceId: slack.seed.teamId,
    sourceWorkspaceName: slack.seed.teamName,
    sourceWorkspaceIconUrl: slack.seed.iconUrl,
    connectedAt: Date.now(),
    botLeftAt: null,
  });

const usernameFor = (personId: string) =>
  Array.findFirst([...LUMEN_USERNAMES], ([key]) => personIdFor(key) === personId).pipe(
    Option.map(([, username]) => username),
    Option.getOrNull,
  );

const withDiscordDetails = (slack: SlackWorld) => {
  for (const channel of slack.channels) {
    const detail = LUMEN_CHANNEL_DETAILS.get(channel.name);
    if (detail) Object.assign(channel, detail);
  }
};

export const discordChannelsInto = (slack: SlackWorld) => {
  const { importId } = slack;
  if (!importId) return;

  slack.channels = channelRows(importId, slack.seed);
  withDiscordDetails(slack);
  slack.patch({ channelCount: slack.channels.length });
};

export const discordSnapshotInto = (slack: SlackWorld) => {
  snapshotInto(slack);
  withDiscordDetails(slack);

  for (const person of slack.people) Object.assign(person, { username: usernameFor(person.id) });

  slack.patch({ sourceWorkspaceDomain: null, sourceEmailDomain: null, detectedIntegrations: [] });
};

export interface AllowPeopleOptions {
  readonly allowPersonIds: ReadonlyArray<string>;
  readonly emails: ReadonlyArray<{ readonly personId: string; readonly email: string }>;
  readonly memberMatches?: ReadonlyArray<{ readonly personId: string; readonly memberId: string }>;
}

const invitable = (slack: SlackWorld) =>
  Array.filter(
    slack.people,
    (person) =>
      !(person.isBot || person.isDeleted) &&
      person.matchedMemberId === null &&
      person.inviteDecision !== "excluded",
  );

const matchMembersInto = (
  slack: SlackWorld,
  memberMatches: AllowPeopleOptions["memberMatches"],
) => {
  const memberByPerson = HashMap.fromIterable(
    Array.map(memberMatches ?? [], ({ personId, memberId }) => [personId, memberId] as const),
  );

  for (const person of slack.people) {
    Option.map(HashMap.get(memberByPerson, person.id), (memberId) =>
      Object.assign(person, {
        matchedMemberId: memberId,
        matchedUserId: `user-${memberId}`,
        inviteDecision: "existing",
        inviteStatus: "alreadyMember",
      }),
    );
  }
};

export const allowPeopleInto = (
  slack: SlackWorld,
  { allowPersonIds, emails, memberMatches }: AllowPeopleOptions,
) => {
  matchMembersInto(slack, memberMatches);

  const allowed = HashSet.fromIterable(allowPersonIds);
  const emailsByPerson = HashMap.fromIterable(
    Array.map(emails, ({ personId, email }) => [personId, email] as const),
  );
  const now = Date.now();
  const joinToken = slack.fields?.joinToken ?? STORY_JOIN_TOKEN;

  for (const person of invitable(slack)) {
    Object.assign(person, {
      inviteDecision: HashSet.has(allowed, person.id) ? "invite" : "skip",
    });
  }

  for (const person of slack.people) {
    Option.map(HashMap.get(emailsByPerson, person.id), (email) =>
      Object.assign(person, {
        inviteDecision: "invite",
        inviteStatus: "invited",
        invitationId: slack.ids.make("invite"),
        invitedAt: now,
        contact: { personId: person.id, email, createdAt: now, updatedAt: now },
      }),
    );
  }

  const alreadyMembers = Array.filter(
    slack.people,
    (person) => !person.isBot && person.matchedMemberId !== null,
  ).length;
  const nextStep = slack.fields?.source === "export" ? "extras" : "announce";

  slack.patch({
    peopleConfirmedAt: now,
    invitedCount: Array.filter(slack.people, (person) => person.inviteStatus === "invited").length,
    joinToken,
    joinLinkDisabledAt: null,
    ...(slack.fields?.wizardStep === "people" ? { wizardStep: nextStep } : {}),
  });

  return {
    allowed: HashSet.size(allowed),
    invited: emails.length,
    alreadyMembers,
    failures: [],
    joinUrl: discordJoinUrl(joinToken),
  };
};

export const announcementPermalink = (slack: SlackWorld, sourceChannelId: string) =>
  `https://discord.com/channels/${slack.seed.teamId}/${sourceChannelId}/1300000000000000001`;

export const skipAnnouncementInto = (slack: SlackWorld) =>
  slack.patch(slack.fields?.wizardStep === "announce" ? { wizardStep: "extras" } : {});

export const leaveServerInto = (slack: SlackWorld) => slack.patch({ botLeftAt: Date.now() });
