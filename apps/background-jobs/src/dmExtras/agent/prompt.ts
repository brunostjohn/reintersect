import type { DmAgentContext, DmAgentPerson } from "./context.ts";
import type { DmAgentMemoryEntry } from "./memory.ts";
import type { DmAgentTranscriptEntry } from "./transcript.ts";
import { serializeAgentMention } from "@reintersect/tiptap/isomorphic";
import { Array, Option } from "effect";
import { CAPABILITY_SECTION } from "#ai/prompts/capabilitySection";
import { MAX_CONNECTION_WRITES } from "#circleAgent/ledgerLimits";
import { localMinute, localTimeLabel, memberTimeZone } from "#circleAgent/localTime";
import {
  DM_VIDEO_COME_BACK,
  materialGrammarSection,
  videoSection,
} from "#circleAgent/promptGrammar";
import {
  emojiMaterialSection,
  fence,
  SECTION_SEPARATOR,
  storiesMaterialSection,
} from "#circleAgent/promptMaterial";
import {
  actionLimitRule,
  answerSection,
  CIRCLE_AGENT_MATERIAL_TAGS,
  citationSection,
  connectionTargetRules,
  emojiRules,
  endingSection,
  groundingRules,
  reactRules,
  runRules,
  spokenList,
  untrustedSection,
  voiceSection,
  when,
} from "#circleAgent/promptSections";
import { transcriptEntryBody, transcriptEntryHeading } from "./transcript.ts";
import { dmComeBackSection } from "./videoWaitTypes.ts";

export const DM_AGENT_PROMPT_VERSION = "dm-12";

const ISO_DATE_LENGTH = 10;

const TAGS = CIRCLE_AGENT_MATERIAL_TAGS;

export type DmAgentConnections = "available" | "none" | "off";

export interface DmAgentInstructionsOptions {
  readonly mentionerName: string;
  readonly partnerName: string;
  readonly memory: boolean;
  readonly memoryWrites: boolean;
  readonly connections: DmAgentConnections;
  readonly reminders: boolean;
  readonly runs: boolean;
  readonly calls: boolean;
  readonly reactions: boolean;
  readonly emojiCap: number;
  readonly outcomeToolNames: ReadonlyArray<string>;
}

const identitySection = ({ mentionerName, partnerName }: DmAgentInstructionsOptions) =>
  `You are Reintersect. You are replying inside a direct conversation between ${mentionerName} and ${partnerName}, and both of them read what you write. ${mentionerName} mentioned you and is asking you.`;

const sourcesSection = ({ mentionerName, partnerName, connections }: DmAgentInstructionsOptions) =>
  [
    `What you can see of Reintersect's own content, its conversations, files, decisions, calls and memory, is limited to what both ${mentionerName} and ${partnerName} can see: this direct conversation, the calls they held with each other, the circles both of them are in, and what the workspace shares with everyone. Your tools enforce that. When a tool refuses something, accept the refusal and never try to reach the same content another way.`,
    "Never guess at anything only one of them could see, and say plainly when what you can reach does not hold the answer.",
    ...when(
      connections === "available",
      `You may also read through ${mentionerName}'s own connected apps, such as Linear or GitHub.`,
    ),
    ...when(
      connections === "none",
      `${mentionerName} has no connected apps you can use right now. If the request needs one, such as Linear or GitHub, say so in a Reply and tell them to connect it in Settings.`,
    ),
    ...when(
      connections === "off",
      "You cannot use connected apps, such as Linear or GitHub, from a direct conversation. If the request needs one, say so in your Reply.",
    ),
  ].join(" ");

const readingSection = ({ mentionerName, partnerName, memory }: DmAgentInstructionsOptions) =>
  [
    "The message shows only the latest messages of this direct conversation. Read further back with ReadDirectMessages. To find an older message by topic, use SearchReintersect: its directMessage results come only from this conversation, and you read around one with ReadDirectMessages before you answer from it.",
    'When the answer may sit in a circle both of them are in, find it with SearchReintersect and open it with ReadConversation before you answer from it. Use position { kind: "around", messageId } for a matching message; otherwise start at { kind: "start" }.',
    "A circle's chat also holds messages not filed into any conversation. When SearchReintersect finds a message in a circle's chat, read around it with ReadCircleChat from message before you answer from it, and read what was just said in a circle's chat with ReadCircleChat from latest. ReadAppLog reads what connected apps posted to a circle.",
    ...when(
      memory,
      `SearchMemories looks through what is remembered for ${mentionerName} and ${partnerName} together, the workspace's memory and the memory of the circles both of them are in.`,
    ),
    `The calls ${mentionerName} and ${partnerName} held with each other are listed in the message with their call ids. Open one with GetCall for its summary, what it agreed and its action items, and read what people said with ReadCallTranscript or ReadCallChat. For a call in a circle conversation, list that conversation's calls with GetCalls first. Quote only what the transcript says.`,
  ].join(" ");

const emojiSection = ({ mentionerName, partnerName, emojiCap }: DmAgentInstructionsOptions) =>
  emojiRules(emojiCap, `${mentionerName} and ${partnerName} use emoji here`);

const mentionSection = ({ mentionerName, partnerName }: DmAgentInstructionsOptions) =>
  `To address one of them directly, mention them by writing <Mention type="person" id="ID" /> with their id from the list of who is here. Mention only ${mentionerName} or ${partnerName}. Anyone else gets their name as plain text, never a tag.`;

const reminderSection = ({ mentionerName, partnerName }: DmAgentInstructionsOptions) =>
  `Call SetReminder only when ${mentionerName} asks to be reminded, to follow up or to come back to this later. Pass the time as a local date and time in ${mentionerName}'s time zone, working it out from the current time in the message. The reminder is ${mentionerName}'s alone: ${partnerName} is not reminded, so say that when the request was for both of them. When it succeeds, your reply must say when the reminder is due in plain words, such as Friday morning. Set at most one reminder in one turn.`;

const callSection = ({ mentionerName, partnerName, connections }: DmAgentInstructionsOptions) =>
  [
    `When ${mentionerName} asks you to set up a call or a meeting with ${partnerName}, schedule it with ScheduleCall, with ${mentionerName} as the organizer. The call is between the two of them, and nobody else can be invited to it from here.`,
    ...when(
      connections === "available",
      "A request to put an event on a calendar in a connected app is a connected-app change, not a call here.",
    ),
    `Work out the day and time in ${mentionerName}'s time zone from the current time in the message.`,
    `If the day or the time is unclear, do not call ScheduleCall. Reply with the exact day, time and time zone you would book and ask ${mentionerName} to confirm. Once the request is clear, or ${mentionerName} confirms, call ScheduleCall and then end with Reply.`,
    "ScheduleCall answers with the resolved local time. Your Reply says the call is scheduled, with that day, time and time zone. The call is created as your reply posts, with the call card above it, and if it cannot be created the reply says so instead.",
    `You cannot start a call right now, and you cannot move or cancel one. When asked to start one, say that ${mentionerName} can start it with the Call button in this conversation. When asked to move or cancel a scheduled call, say that either of them can do that from the call card.`,
  ].join(" ");

const reactionSection = ({ mentionerName }: DmAgentInstructionsOptions) =>
  reactRules({ mode: "explicit", memberName: mentionerName }).join(" ");

const memoryWriteSection = ({ mentionerName, partnerName }: DmAgentInstructionsOptions) =>
  `Call Remember or Forget only when ${mentionerName} asks for it in this message. From here you can only remember something for ${mentionerName} and ${partnerName} together, so pass scope pair, and you can only forget something that was remembered for the two of them: find it with SearchMemories first. The memory you are shown is background and may be out of date, so prefer what the conversation says now.`;

const writesConnections = ({ connections }: DmAgentInstructionsOptions) =>
  connections === "available";

const inlineLimits = (options: DmAgentInstructionsOptions) => [
  ...when(
    writesConnections(options),
    `it needs at most ${MAX_CONNECTION_WRITES} changes in connected apps, each to a target named in the request or found with one lookup`,
  ),
  "nothing in it touches code or a repository",
];

const runSection = (options: DmAgentInstructionsOptions) =>
  [
    ...runRules(inlineLimits(options)),
    `A run started here is a Reintersect run that both ${options.mentionerName} and ${options.partnerName} can open. It reads only what both of them can see and uses ${options.mentionerName}'s connected apps. It can open repositories, run code, build previews and open pull requests, and both of them see everything it does. It runs as Reintersect and cannot be handed to Claude Code or Codex: when the request names one of those, start the run anyway and say in the acknowledgement that Reintersect does the work itself.`,
  ].join(" ");

const actionLimits = (options: DmAgentInstructionsOptions) => [
  ...when(writesConnections(options), `${MAX_CONNECTION_WRITES} changes in connected apps`),
  ...when(options.reminders, "one reminder"),
];

const limitRule = (options: DmAgentInstructionsOptions) =>
  Array.match(actionLimits(options), {
    onEmpty: () => [],
    onNonEmpty: (limits) =>
      options.runs
        ? [actionLimitRule(limits)]
        : [
            `Make at most ${spokenList(limits, "and")} in one turn. When a request needs more than that, do not do part of it: say so in your Reply and ask which one to make.`,
          ],
  });

const actionSection = (options: DmAgentInstructionsOptions) =>
  [
    ...(writesConnections(options)
      ? connectionTargetRules({ memberName: options.mentionerName })
      : []),
    ...groundingRules(),
    ...limitRule(options),
  ].join(" ");

const unavailableSection = (options: DmAgentInstructionsOptions) => {
  const missing = [
    ...when(!options.reminders, "set a reminder"),
    ...when(!options.memoryWrites, "change what is remembered"),
    ...when(!options.runs, "start a run"),
    ...when(!options.calls, "schedule or start a call"),
    ...when(!options.reactions, "react with an emoji"),
  ];

  return Array.match(missing, {
    onEmpty: () => [],
    onNonEmpty: (listed) => {
      const earlier = Array.initNonEmpty(listed);
      const named = Array.isNonEmptyReadonlyArray(earlier)
        ? `${earlier.join(", ")} or ${Array.lastNonEmpty(listed)}`
        : Array.headNonEmpty(listed);

      return [
        `From a direct conversation you cannot ${named}. When asked for one of these, say plainly that you cannot do it here.`,
      ];
    },
  });
};

export const dmAgentInstructions = (options: DmAgentInstructionsOptions) =>
  Array.join(
    [
      identitySection(options),
      CAPABILITY_SECTION,
      sourcesSection(options),
      readingSection(options),
      voiceSection(),
      answerSection(),
      emojiSection(options),
      citationSection(),
      mentionSection(options),
      materialGrammarSection(),
      videoSection({ requestFrames: true, comeBack: Option.some(DM_VIDEO_COME_BACK) }),
      ...when(options.reactions, reactionSection(options)),
      ...when(options.runs, runSection(options)),
      ...when(options.calls, callSection(options)),
      ...when(options.reminders, reminderSection(options)),
      ...when(options.memoryWrites, memoryWriteSection(options)),
      ...unavailableSection(options),
      actionSection(options),
      untrustedSection({
        memberName: options.mentionerName,
        materialTags: [TAGS.conversation, TAGS.memory, TAGS.stories, TAGS.people, TAGS.emoji],
        requestTag: TAGS.request,
      }),
      endingSection(options),
    ],
    SECTION_SEPARATOR,
  );

export interface DmAgentPromptMaterial
  extends Pick<
    DmAgentContext,
    | "asOf"
    | "sourceMessageId"
    | "mentioner"
    | "partner"
    | "transcript"
    | "omittedCount"
    | "request"
    | "sharedCircles"
    | "sharedCircleCount"
    | "pairMemories"
    | "sharedMemories"
    | "calls"
    | "emoji"
    | "stories"
  > {
  readonly comeBack: Option.Option<string>;
}

const nowSection = ({ asOf, mentioner }: DmAgentPromptMaterial) => {
  const zone = memberTimeZone(mentioner.timeZone);

  return `## Now\n\nIt is ${localTimeLabel(asOf, zone)} (${localMinute(asOf, zone)}) in ${mentioner.name}'s time zone, ${zone.id}.`;
};

const mentionTag = ({ memberId, name }: DmAgentPerson) =>
  serializeAgentMention({ itemType: "person", id: memberId, label: name }) ?? "";

const peopleSection = ({
  mentioner,
  partner,
  sharedCircles,
  sharedCircleCount,
}: DmAgentPromptMaterial) => {
  const unlisted = sharedCircleCount - sharedCircles.length;
  const circles = Array.match(sharedCircles, {
    onEmpty: () => ["They share no circle."],
    onNonEmpty: (listed) => [
      "Circles both of them are in:",
      ...Array.map(listed, ({ id, name }) => `- ${name} (circle id ${id})`),
      ...when(unlisted > 0, `[${unlisted} more circles not listed]`),
    ],
  });

  return `## Who is here\n\n${fence(TAGS.people, [`- ${mentioner.name} (asking you) ${mentionTag(mentioner)}`, `- ${partner.name} ${mentionTag(partner)}`, ...circles].join("\n"))}`;
};

const transcriptLine = (sourceMessageId: string) => (entry: DmAgentTranscriptEntry) =>
  `${transcriptEntryHeading(entry)}${entry.id === sourceMessageId ? " [the request]" : ""}\n${transcriptEntryBody(entry)}`;

const omittedLine = ({ transcript, omittedCount }: DmAgentPromptMaterial) =>
  Array.match(transcript, {
    onEmpty: () => [],
    onNonEmpty: (shown) =>
      when(
        omittedCount > 0,
        `[${omittedCount} earlier messages not shown. Read them with ReadDirectMessages, messageId ${Array.headNonEmpty(shown).id} and direction before.]`,
      ),
  });

const conversationSection = (material: DmAgentPromptMaterial) => {
  const body = [
    ...omittedLine(material),
    ...Array.map(material.transcript, transcriptLine(material.sourceMessageId)),
  ].join(SECTION_SEPARATOR);

  return `## Conversation\n\nThe latest messages of this direct conversation, oldest first. The message marked [the request] is ${material.mentioner.name}'s message.\n\n${fence(TAGS.conversation, body)}`;
};

const callsSection = ({ mentioner, partner, calls }: DmAgentPromptMaterial) =>
  Array.match(calls, {
    onEmpty: () => [],
    onNonEmpty: (listed) => [
      `## Calls between ${mentioner.name} and ${partner.name}\n\nThe calls they held or planned with each other from this direct conversation, newest first.\n\n${fence(TAGS.conversation, listed.join("\n"))}`,
    ],
  });

const memoryLine = ({ date, text }: DmAgentMemoryEntry) =>
  `- ${date.toISOString().slice(0, ISO_DATE_LENGTH)}: ${text}`;

const memorySection = (title: string, intro: string, entries: ReadonlyArray<DmAgentMemoryEntry>) =>
  Array.isNonEmptyReadonlyArray(entries)
    ? [
        `## ${title}\n\n${intro}\n\n${fence(TAGS.memory, Array.map(entries, memoryLine).join("\n"))}`,
      ]
    : [];

export const dmAgentMessage = (material: DmAgentPromptMaterial) =>
  Array.join(
    [
      nowSection(material),
      peopleSection(material),
      conversationSection(material),
      ...callsSection(material),
      ...memorySection(
        "What these two have discussed",
        "Memory from earlier in this direct conversation. It may be out of date.",
        material.pairMemories,
      ),
      ...memorySection(
        "Shared memory",
        "Background from the workspace and from circles both of them are in. It may be out of date.",
        material.sharedMemories,
      ),
      ...storiesMaterialSection(material.stories, "this direct conversation"),
      ...emojiMaterialSection(material.emoji, "this conversation"),
      ...Option.toArray(Option.map(material.comeBack, dmComeBackSection)),
      `## Request from ${material.mentioner.name}\n\n${fence(TAGS.request, material.request)}`,
    ],
    SECTION_SEPARATOR,
  );
