import type { CircleStatusOption } from "#circleAgent/conversationStatus/types";
import type { CircleAgentContext } from "./contextTypes";
import type { CircleAgentInstructionsOptions, PromptedInstructionsOptions } from "./promptSections";
import { Array, Option, pipe } from "effect";
import { CAPABILITY_SECTION } from "#ai/prompts/capabilitySection";
import { runMaterialSection } from "#circleAgent/runReport/prompt";
import { allowsWrite, offersOutcome } from "./modes";
import { pinToCircleOffered } from "./pinToCircle";
import { CIRCLE_VIDEO_COME_BACK, materialGrammarSection, videoSection } from "./promptGrammar";
import {
  customStatusesSection,
  emojiMaterialSection,
  fence,
  memoryMaterialSection,
  nowSection,
  peopleSection,
  requestSection,
  SECTION_SEPARATOR,
  storiesMaterialSection,
  ThreadFocus,
  threadSection,
} from "./promptMaterial";
import {
  noRequestUntrustedSection,
  runReportSection,
  unpromptedInstructions,
  unpromptedMessageSections,
} from "./promptModes";
import { dmReachSection, notepadSection, steeringSection } from "./promptNotepad";
import { notepadMaterialSections } from "./promptOrigin";
import {
  actionLimitRule,
  answerSection,
  CIRCLE_AGENT_MATERIAL_TAGS,
  callReadSection,
  chatReadSection,
  chatSection,
  checkBackSection,
  checkBackTurnSection,
  citationSection,
  connectionTargetRules,
  conversationStatusSection,
  emojiSection,
  endingSection,
  groundingRules,
  identitySection,
  mentionSection,
  offers,
  pinSection,
  reactSection,
  runRules,
  steerRunSection,
  surfacedSection,
  untrustedSection,
  voiceSection,
  when,
} from "./promptSections";
import { visualReplySection } from "./promptVisual";
import { checkBackOffered } from "./scheduleCheckBack";
import { MAX_CIRCLE_WRITES } from "./writeLedger";

export const CIRCLE_AGENT_PROMPT_VERSION = "18";

const sourcesSection = ({ memberName, connectionsAvailable }: PromptedInstructionsOptions) =>
  [
    "What you can see of Reintersect's own content, its conversations, files, decisions and memory, is limited to what every member of this circle can see. Your tools enforce that. When a tool refuses something, accept the refusal and never try to reach the same content another way.",
    ...when(
      connectionsAvailable,
      `You may also read through ${memberName}'s own connected apps, such as Linear or GitHub.`,
    ),
    ...when(
      !connectionsAvailable,
      `${memberName} has no connected apps you can use right now. If the request needs one, such as Linear or GitHub, say so in a Reply and tell them to connect it in Settings; a run would not have it either.`,
    ),
  ].join(" ");

const scheduleSection = ({ memberName, connectionsAvailable }: PromptedInstructionsOptions) =>
  [
    `When ${memberName} asks you to set up a call or a meeting in this conversation, schedule it with ScheduleCall, with ${memberName} as the organizer.`,
    ...when(
      connectionsAvailable,
      "A request to put an event on a calendar in a connected app is a connected-app change, not a call here.",
    ),
    `Work out the day and time in ${memberName}'s time zone from the time given in the message. Invite members of this circle by their mention or their name. Invite someone outside Reintersect only by an email address someone wrote out in full, and never guess or complete one.`,
    `If the day, the time or who to invite is unclear, do not call ScheduleCall. Reply with the exact day, time and time zone you would book and who you would invite, and ask ${memberName} to confirm. Once the request is clear, or ${memberName} confirms, call ScheduleCall and then end with Reply.`,
    "ScheduleCall answers with the resolved local time. Your Reply says the call is scheduled, with that day, time and time zone and who is invited. The call is created as your reply posts, with the call card under it, and if it cannot be created the reply says so instead.",
  ].join(" ");

const writesConnections = ({ traits, connectionsAvailable }: CircleAgentInstructionsOptions) =>
  connectionsAvailable && traits.connectionTools && traits.connectionWriteLimit > 0;

const writesMemory = ({ traits, capabilities }: CircleAgentInstructionsOptions) =>
  capabilities.memory && allowsWrite(traits, "memory");

const inlineLimits = (options: PromptedInstructionsOptions) => [
  ...when(
    writesConnections(options),
    `it needs at most ${options.traits.connectionWriteLimit} changes in connected apps, each to a target named in the request or found with one lookup`,
  ),
  "nothing in it touches code or a repository",
];

const SLOW_APP_RULE =
  "A connected app that does not answer within 20 seconds hands its work to a run. When a tool result says the request continues in a run, call StartRun next, with an acknowledgement that says you are continuing in a run, and do not call that app again yourself.";

const runSection = (options: PromptedInstructionsOptions) =>
  [...runRules(inlineLimits(options)), ...when(writesConnections(options), SLOW_APP_RULE)].join(
    " ",
  );

const decisionSection = ({ memberName }: PromptedInstructionsOptions) =>
  `Call StartDecision when ${memberName} asks you to decide or resolve the conversation, or to record a decision. Asking what was decided is a question, so answer it instead. What a call agreed is not a Decision; StartDecision records one, and only when ${memberName} asks for it.`;

const memorySection = ({ memberName }: PromptedInstructionsOptions) =>
  `Call Remember or Forget only when ${memberName} asks for it in this message. You can only change this circle's memory. The memory you are shown is background and may be out of date, so prefer what the conversation says now.`;

const pinOffered = ({ traits, capabilities }: CircleAgentInstructionsOptions) =>
  pinToCircleOffered({ traits, pin: capabilities.pin });

const actionLimits = (options: PromptedInstructionsOptions) => [
  ...when(
    writesConnections(options),
    `${options.traits.connectionWriteLimit} changes in connected apps`,
  ),
  ...when(pinOffered(options), `${MAX_CIRCLE_WRITES.bookmark} pins`),
  ...when(checkBackOffered(options.traits), `${MAX_CIRCLE_WRITES.checkBack} check back`),
  ...when(options.conversationStatus === true, `${MAX_CIRCLE_WRITES.status} status changes`),
];

const actionSection = (options: PromptedInstructionsOptions) =>
  [
    ...(writesConnections(options) ? connectionTargetRules(options) : []),
    ...groundingRules(),
    ...Array.match(actionLimits(options), {
      onEmpty: () => [],
      onNonEmpty: (limits) => [actionLimitRule(limits)],
    }),
  ].join(" ");

const circleUntrustedSection = ({ memberName }: PromptedInstructionsOptions) => {
  const { request, conversation, ...material } = CIRCLE_AGENT_MATERIAL_TAGS;

  return untrustedSection({
    memberName,
    materialTags: Array.prepend(Object.values(material), conversation),
    requestTag: request,
  });
};

const followUpSection = ({ memberName }: PromptedInstructionsOptions) =>
  `${memberName} replied in a thread that belongs to you without mentioning you, so first decide whether this reply is for you. It is for you only when it follows your own reply directly and continues it, such as "can you also file that" right after your answer, or when it asks you by name. When a teammate wrote the reply just before this one, it is for that teammate, even when you could answer it: call StayQuiet. Thanks, agreement or side talk between people also gets StayQuiet. If it only thanks or praises you or your answer, call React instead. When in doubt, call StayQuiet.`;

const dmReachShown = ({ traits, mode }: PromptedInstructionsOptions) =>
  traits.dmReach && mode === "explicit";

const reportsRun = (options: PromptedInstructionsOptions) => options.traits.source === "run";

const checkBackTurn = (options: PromptedInstructionsOptions) =>
  `${checkBackTurnSection(options)} ${CIRCLE_VIDEO_COME_BACK}`;

const promptedInstructions = (options: PromptedInstructionsOptions) =>
  [
    identitySection(options),
    CAPABILITY_SECTION,
    ...when(options.mode === "implicit", followUpSection(options)),
    sourcesSection(options),
    ...when(dmReachShown(options), dmReachSection(options)),
    voiceSection(),
    answerSection(),
    emojiSection(options),
    citationSection(),
    visualReplySection(),
    callReadSection(),
    chatReadSection(),
    surfacedSection(),
    ...when(offersOutcome(options.traits, "ScheduleCall"), scheduleSection(options)),
    reportsRun(options) ? runReportSection(options.memberName) : mentionSection(options),
    materialGrammarSection(),
    videoSection({
      requestFrames: options.traits.source === "message",
      comeBack: Option.none(),
    }),
    ...when(offers(options, "React"), reactSection(options)),
    ...when(offers(options, "StartChat"), chatSection()),
    ...when(offers(options, "StartRun"), runSection(options)),
    ...when(offers(options, "StartDecision"), decisionSection(options)),
    ...when(writesMemory(options), memorySection(options)),
    ...when(pinOffered(options), pinSection(options)),
    ...when(checkBackOffered(options.traits), checkBackSection(options)),
    ...Option.toArray(Option.map(Option.fromNullable(options.liveRun), steerRunSection)),
    ...when(options.conversationStatus === true, conversationStatusSection(options)),
    ...when(allowsWrite(options.traits, "note"), notepadSection(options)),
    actionSection(options),
    reportsRun(options) ? noRequestUntrustedSection() : circleUntrustedSection(options),
    steeringSection(),
    ...when(options.traits.source === "checkBackPromise", checkBackTurn(options)),
    endingSection(options),
  ].join(SECTION_SEPARATOR);

export const circleAgentInstructions = (options: CircleAgentInstructionsOptions) =>
  Option.match(options.speaker, {
    onSome: ({ name }) => promptedInstructions({ ...options, memberName: name }),
    onNone: () => unpromptedInstructions(options),
  });

const promptedFocus = (context: CircleAgentContext, memberName: string) =>
  Option.match(context.checkBack, {
    onSome: () => ThreadFocus.Promise(),
    onNone: () =>
      Option.match(context.run, {
        onSome: () => ThreadFocus.Run(),
        onNone: () => ThreadFocus.Request({ memberName }),
      }),
  });

const threadFocus = (context: CircleAgentContext) =>
  Option.match(context.speaker, {
    onNone: () => ThreadFocus.Anchor(),
    onSome: ({ name }) => promptedFocus(context, name),
  });

export interface CircleAgentMessageOptions {
  readonly customStatuses?: ReadonlyArray<CircleStatusOption>;
}

export const circleAgentMessage = (
  context: CircleAgentContext,
  { customStatuses = [] }: CircleAgentMessageOptions = {},
) =>
  [
    nowSection(context),
    `## Conversation brief\n\n${fence(CIRCLE_AGENT_MATERIAL_TAGS.conversation, context.brief)}`,
    ...pipe(
      context.thread,
      Option.map((thread) => threadSection({ thread, focus: threadFocus(context) })),
      Option.toArray,
    ),
    ...Array.match(context.memories, {
      onEmpty: () => [],
      onNonEmpty: (memories) => [memoryMaterialSection(memories)],
    }),
    ...storiesMaterialSection(context.stories),
    peopleSection({
      roster: context.roster,
      asker: Option.map(context.speaker, ({ memberId }) => memberId),
    }),
    ...emojiMaterialSection(context.emoji),
    ...customStatusesSection(customStatuses),
    ...notepadMaterialSections(context),
    ...Option.match(context.speaker, {
      onNone: () => unpromptedMessageSections(context),
      onSome: (speaker) => [
        Option.match(context.run, {
          onNone: () => requestSection({ ...context, speaker }),
          onSome: runMaterialSection,
        }),
      ],
    }),
  ].join(SECTION_SEPARATOR);
