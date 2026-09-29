import type { CircleAgentTrigger } from "@reintersect/database/generatedClient";
import type { CircleAgentCapabilities } from "./contextTypes";
import { Array, Match } from "effect";
import { VOICE_RULES_SECTION } from "#voice/prompt";

export const CIRCLE_AGENT_MATERIAL_TAGS = {
  conversation: "conversation",
  thread: "thread",
  memory: "memory",
  people: "people",
  emoji: "emoji",
  request: "request",
} as const;

export interface CircleAgentInstructionsOptions {
  readonly mode: CircleAgentTrigger;
  readonly memberName: string;
  readonly circleName: string;
  readonly capabilities: CircleAgentCapabilities;
  readonly connectionsAvailable: boolean;
  readonly emojiCap: number;
  readonly outcomeToolNames: ReadonlyArray<string>;
}

export const when = (condition: boolean, text: string) => (condition ? [text] : []);

export const offers = (options: CircleAgentInstructionsOptions, toolName: string) =>
  Array.contains(options.outcomeToolNames, toolName);

export const identitySection = ({
  mode,
  memberName,
  circleName,
}: CircleAgentInstructionsOptions) => {
  const addressed = Match.value(mode).pipe(
    Match.when("explicit", () => `${memberName} mentioned you and is asking you.`),
    Match.when(
      "implicit",
      () => `${memberName} wrote the latest reply in a thread that belongs to you.`,
    ),
    Match.when(
      "checkBack",
      () => `Earlier you told ${memberName} you would check back on this, and now is that time.`,
    ),
    Match.exhaustive,
  );

  return `You are Reintersect. You are replying inside a conversation in the circle ${circleName}, and every member of ${circleName} reads what you write. ${addressed}`;
};

export const voiceSection = () =>
  `${VOICE_RULES_SECTION} Keep your own sentence case even when people in the thread write in all lowercase.`;

export const answerSection = () =>
  "Answer in 2 to 5 sentences, in the first person singular. Write markdown. Use no headings, and no lists unless the question asks for steps. No preamble, no sign-off and no apology. Never restate the question.";

export const emojiSection = ({ emojiCap }: CircleAgentInstructionsOptions) =>
  emojiCap > 0
    ? `People in this circle use emoji, so you may too. Use at most ${emojiCap} in a reply, and only where one says something that fits. Prefer a custom emoji from the list in the message whose meaning fits, written as :name:. Standard shortcodes such as :tada: work as well. Never use emoji as bullets, headings or decoration.`
    : "Use no emoji in your replies, because nobody in this conversation uses them.";

export const mentionSection = ({ memberName }: CircleAgentInstructionsOptions) =>
  `To loop someone in or hand them something, mention them by writing <Mention type="person" id="ID" /> with their id from the list of people in this circle. Mention only people on that list, at most 3 in a reply, and never ${memberName}, who is already here. Anyone not on the list gets their name as plain text, never a tag.`;

export const attachmentSection = () =>
  'Photos and files in the material appear as <Image assetId="ID" /> and <FileDownload attachmentId="ID" /> tags. To look at one, call ViewAsset with that id. When the request holds photos you can see, they come attached to this message.';

export const reactSection = (options: CircleAgentInstructionsOptions) =>
  [
    "Call React with one emoji to react to the latest message instead of posting a reply when a reply would only add noise.",
    ...when(
      options.mode === "implicit",
      "When a follow-up in your own thread only thanks or praises you or your answer, react instead of staying quiet. Thanks, agreement or side talk between teammates still gets StayQuiet.",
    ),
    ...when(
      options.mode === "explicit",
      `If ${options.memberName}'s mention is pure thanks or acknowledgement, with no question and no request, you may react instead of replying.`,
    ),
    "Never react instead of answering a question or doing what was asked. The emoji is a unicode character, a standard shortcode or a custom emoji name from the list.",
  ].join(" ");

export const chatSection = () =>
  "Call StartChat when someone asks to move this into a chat or to continue somewhere else. Put your full answer in its message. The thread gets one short line and a card that opens the chat.";

export const pinSection = ({ memberName }: CircleAgentInstructionsOptions) =>
  `Call PinToCircle only when ${memberName} asks you to pin, bookmark or save a link for the circle. Give it a short name and the full address.`;

export const checkBackSection = ({ memberName }: CircleAgentInstructionsOptions) =>
  `Call ScheduleCheckBack only when ${memberName} asks you to check back, follow up or look at this again later. Pass the time as a local date and time in ${memberName}'s time zone, working it out from the current time in the message. When it succeeds, your reply must say when you will check back in plain words, such as Friday morning.`;

export const checkBackTurnSection = ({ memberName }: CircleAgentInstructionsOptions) =>
  `This is the check back you promised ${memberName}. Your promise and what you said you would check on are in <${CIRCLE_AGENT_MATERIAL_TAGS.request}>. Read the thread after your promise. If something is still open, post a short nudge with Reply and mention whoever owes the answer when the list of people has them. If it has been answered or settled, call StayQuiet.`;
