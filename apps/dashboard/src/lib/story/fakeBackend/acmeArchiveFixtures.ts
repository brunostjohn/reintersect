import type { ArchiveMessage } from "$lib/components/chatArchive/archiveGrouping";
import type { SlackWorkspaceSeed } from "./types";
import { Array } from "effect";
import { storyFile, storyMessage } from "$lib/components/chatArchive/archiveStoryFixtures";
import { DAY_MS, personRows, STORY_NOW, sourceChannelIdFor } from "./slackRows";

const MINUTE_MS = 60_000;

const LINES: Readonly<Record<string, ReadonlyArray<string>>> = {
  general: [
    "Welcome Chloe and Ravi! Say hi in the thread 👋",
    "Office is closed on Friday for the bank holiday.",
    "All hands moved to 4pm so the Tokyo folks can join.",
    "Reminder: expense reports are due by the 5th.",
    "New coffee machine on the second floor. Please be gentle with it.",
  ],
  engineering: [
    "Shipping the search index rebuild today, behind the flag first.",
    "p95 on the API is back under 200ms after the cache fix.",
    "Can someone review the migration PR before lunch?",
    "Deploy 2026.09.18 is out. Green across the board.",
    "Heads up, staging is down for the Postgres upgrade until 3pm.",
    "The flaky checkout test was a timezone bug. Fixed in main.",
    "We are dropping Node 18 support next sprint.",
    "Pairing on the websocket reconnect issue this afternoon if anyone wants in.",
  ],
  incidents: [
    "Declaring an incident. Login is failing for some SSO users.",
    "Root cause looks like an expired certificate on the IdP side.",
    "Mitigated. Rolling out the permanent fix now.",
    "Postmortem doc is up, comments welcome before Thursday.",
    "Queue backlog is draining, about 12 minutes to catch up.",
  ],
  design: [
    "New onboarding flow is ready for critique.",
    "Updated the button tokens, please pull the latest library.",
    "Dark mode contrast check passed on every screen.",
    "Here are three directions for the empty states.",
  ],
};

const FALLBACK_LINES = [
  "Notes from today's sync are in the doc.",
  "Thanks everyone, this was a great week.",
  "Quick question about the plan for next quarter.",
];

const DETAILED_GROUPS = ["general", "engineering", "incidents", "design"];

const REACTIONS = [
  { name: "tada", unicode: "🎉", count: 4, sourceUserIds: ["UMAYA", "UOMAR", "UPRIYA", "UAIKO"] },
  { name: "eyes", unicode: "👀", count: 2, sourceUserIds: ["UJONAS", "UKWAME"] },
  { name: "shipit", unicode: null, count: 3, sourceUserIds: ["UPRIYA", "UDIEGO", "UKWAME"] },
];

export const acmeArchive = (seed: SlackWorkspaceSeed): ReadonlyArray<ArchiveMessage> => {
  const authors = Array.filter(personRows("archive", seed), (person) => !person.isBot);
  const kept = Array.filter(seed.channels, (channel) => channel.group !== null);

  return Array.flatMap(kept, (channel, channelIndex) => {
    const group = channel.group ?? "general";
    const detailed = DETAILED_GROUPS.includes(group);
    const lines = LINES[group] ?? FALLBACK_LINES;
    const count = Math.min(channel.messages, detailed ? 9 : 3);
    const slackChannel = {
      sourceChannelId: sourceChannelIdFor(channel.name),
      name: channel.name,
    };

    return Array.flatMap(
      Array.makeBy(count, (index) => index),
      (index) => {
        const createdAt = STORY_NOW - (count - index) * 2 * DAY_MS - channelIndex * 37 * MINUTE_MS;
        const author = authors[(channelIndex * 3 + index) % authors.length];
        const id = `archive${channelIndex}m${index}`;
        const threaded = detailed && index % 4 === 1;
        const message = storyMessage({
          id,
          text: lines[index % lines.length] ?? FALLBACK_LINES[0],
          createdAt,
          author,
          channel: slackChannel,
          overrides: {
            reactions: index % 3 === 0 ? [REACTIONS[index % REACTIONS.length]] : [],
            files:
              detailed && index % 5 === 2
                ? [storyFile({ id: `${id}file`, messageId: id, sourceFileId: `F${id}` })]
                : [],
            ...(threaded
              ? {
                  kind: "threadParent" as const,
                  sourceThreadId: `${createdAt / 1000}.000100`,
                  replyCount: 2,
                  latestReplyAt: createdAt + 12 * MINUTE_MS,
                }
              : {}),
          },
        });

        if (!threaded) return [message];

        return [
          message,
          ...Array.makeBy(2, (reply) =>
            storyMessage({
              id: `${id}r${reply}`,
              text: reply === 0 ? "On it." : "Done, thanks for flagging.",
              createdAt: createdAt + (reply + 1) * 6 * MINUTE_MS,
              author: authors[(channelIndex + reply + 1) % authors.length],
              channel: slackChannel,
              overrides: { kind: "threadReply", sourceThreadId: message.sourceThreadId },
            }),
          ),
        ];
      },
    );
  });
};
