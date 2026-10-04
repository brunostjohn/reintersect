// i18n-ignore-file: storybook fixtures with Slack workspace and channel names

import type { ChatImportChannelRow, ChatImportRow } from "$lib/components/chatImport/types";
import { Array, Option } from "effect";
import {
  storyChannel,
  storyGroup,
  storyImportRow,
} from "$lib/components/chatImport/story/slackStoryFixtures";
import { partnerChannels } from "./partnerChannels";

const STORY_POSTED_AT = Date.UTC(2026, 9, 2, 15, 30);

const logo = (fill: string, letter: string) =>
  `data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 36 36'><rect width='36' height='36' rx='8' fill='${encodeURIComponent(fill)}'/><text x='18' y='24' font-family='sans-serif' font-size='16' font-weight='700' text-anchor='middle' fill='white'>${letter}</text></svg>`;

export const STORY_SHARED_TEAMS = [
  { sourceWorkspaceId: "TGLOBEX", name: "Globex", iconUrl: logo("#0f766e", "G") },
  { sourceWorkspaceId: "TINITECH", name: "Initech", iconUrl: null },
  { sourceWorkspaceId: "TUMBRELLA", name: "Umbrella", iconUrl: logo("#b91c1c", "U") },
  { sourceWorkspaceId: "TSOYLENT", name: "Soylent", iconUrl: logo("#4d7c0f", "S") },
  { sourceWorkspaceId: "TVANDELAY", name: "Vandelay Industries", iconUrl: null },
  { sourceWorkspaceId: "TWONKA", name: "Wonka", iconUrl: logo("#7c3aed", "W") },
].map((team) => ({ ...team, importId: "import-story", createdAt: 0 }));

const BASE_CHANNELS: readonly ChatImportChannelRow[] = [
  storyChannel({ id: "general", name: "general", groupId: "group-general", isGeneral: true }),
  storyChannel({ id: "eng", name: "eng", groupId: "group-eng" }),
  storyChannel({ id: "eng-infra", name: "eng-infra", groupId: "group-eng" }),
  storyChannel({ id: "support", name: "support", groupId: "group-customers" }),
];

const OFFERED = [
  { id: "ext-globex-launch", group: "group-globex", teamIds: ["TGLOBEX"] },
  { id: "ext-initech-pilot", group: "group-initech", teamIds: ["TINITECH", "TUMBRELLA"] },
  { id: "ext-hooli-billing", group: "group-hooli", teamIds: ["THOOLI"] },
] as const;

interface PartnerRowOptions {
  readonly wizardStep?: ChatImportRow["wizardStep"];
  readonly creating?: boolean;
  readonly connected?: ReadonlyArray<string>;
  readonly posted?: ReadonlyArray<string>;
  readonly offered?: number;
  readonly withUnavailable?: boolean;
}

export const partnersRow = ({
  wizardStep = "partners",
  creating = false,
  connected = Array.map(OFFERED, ({ id }) => id),
  posted = [],
  offered = OFFERED.length,
  withUnavailable = true,
}: PartnerRowOptions = {}): ChatImportRow => {
  const offeredChannels = Array.map(Array.take(OFFERED, offered), ({ id, group, teamIds }) =>
    storyChannel({
      id,
      name: id,
      groupId: group,
      sharedWithTeamIds: teamIds,
      reconnectAfterImport: Array.contains(connected, id),
      connectInvitePostedAt: Array.contains(posted, id) ? STORY_POSTED_AT : null,
    }),
  );
  const unavailable = withUnavailable
    ? [
        storyChannel({
          id: "ext-soylent-escalations",
          name: "ext-soylent-escalations",
          groupId: "group-customers",
          sharedWithTeamIds: ["TSOYLENT"],
        }),
        storyChannel({
          id: "ext-vandelay-rfp",
          name: "ext-vandelay-rfp",
          groupId: "group-eng",
          decision: "fold",
          sharedWithTeamIds: ["TVANDELAY"],
        }),
        storyChannel({
          id: "ext-wonka-archive",
          name: "ext-wonka-archive",
          groupId: null,
          sharedWithTeamIds: ["TWONKA"],
        }),
      ]
    : [];
  const channels = [...BASE_CHANNELS, ...offeredChannels, ...unavailable];
  const groupTeam = (id: string) => (creating ? null : `team-${id}`);
  const groups = [
    storyGroup({ id: "group-general", name: "General", position: 0, channels, emoji: "🌀" }),
    storyGroup({ id: "group-eng", name: "Engineering", position: 1, channels, emoji: "🛠️" }),
    storyGroup({
      id: "group-customers",
      name: "Customers",
      position: 2,
      channels,
      emoji: "🤝",
      teamId: groupTeam("group-customers"),
    }),
    storyGroup({
      id: "group-globex",
      name: "Globex launch",
      position: 3,
      channels,
      emoji: "🚀",
      teamId: groupTeam("group-globex"),
    }),
    storyGroup({
      id: "group-initech",
      name: "Initech pilot",
      position: 4,
      channels,
      emoji: "🧪",
      teamId: groupTeam("group-initech"),
    }),
    storyGroup({
      id: "group-hooli",
      name: "Hooli billing",
      position: 5,
      channels,
      emoji: "💳",
      teamId: groupTeam("group-hooli"),
    }),
  ];

  return storyImportRow({
    wizardStep,
    circlesStatus: creating ? "running" : "completed",
    groups: Array.filter(groups, (group) => group.channels.length > 0),
    channels,
    sharedTeams: STORY_SHARED_TEAMS,
  });
};

export const storyPartnerEntry = (id: string, row: ChatImportRow = partnersRow()) =>
  Option.getOrThrow(Array.findFirst(partnerChannels(row), (entry) => entry.id === id));
