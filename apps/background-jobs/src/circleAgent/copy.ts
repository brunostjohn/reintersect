import type {
  MemoryChangeKind,
  MemoryLineEnding,
  ReplyActionFailureCategory,
  ReplyCircle,
  ReplyMember,
} from "./replyTypes.ts";
import {
  MentionIdSchema,
  makeMentionNode,
  personMentionNode,
  textNode,
} from "@reintersect/tiptap/isomorphic";
import { HashMap, Match, Option, pipe, String } from "effect";

const TOOLKIT_DISPLAY_NAMES = HashMap.fromIterable<string, string>([
  ["linear", "Linear"],
  ["github", "GitHub"],
  ["slack", "Slack"],
  ["notion", "Notion"],
  ["googledrive", "Google Drive"],
  ["gmail", "Gmail"],
]);

export const UNKNOWN_TOOLKIT_NAME = "the app";

export const PAUSED_REPLY = "I'm paused for maintenance. Mention me again shortly.";

export const FAILED_REPLY = "Couldn't answer that. Mention me to try again.";

export const CALL_NOT_SCHEDULED_REPLY = "Couldn't schedule the call. Mention me to try again.";

export const RUN_ACKNOWLEDGEMENT_FALLBACK = "Starting a run for this.";

export const HANDOFF_ACKNOWLEDGEMENT =
  "This needs more than a quick answer, so I've started a run.";

export const OUT_OF_TIME_LINE = "Ran out of time before finishing. Here's what happened.";

export const CHAT_HANDOFF_LINE = "This is getting long, so let's keep going here.";

export const CHAT_REQUESTED_LINE = "Let's keep going here.";

export const CHAT_POINTER_LINE = "This thread continues in a chat.";

export const toolkitDisplayName = (slug: string) =>
  pipe(
    HashMap.get(TOOLKIT_DISPLAY_NAMES, slug.toLowerCase()),
    Option.getOrElse(() => String.capitalize(slug)),
  );

const memberMention = (member: ReplyMember) => personMentionNode(member.id, member.name);

const circleMention = (circle: ReplyCircle) =>
  makeMentionNode({
    itemType: "circle",
    id: MentionIdSchema.make(circle.id),
    text: circle.name,
    emoji: null,
  });

export const noModelReply = (member: ReplyMember) => [
  textNode("I can't reply until "),
  memberMention(member),
  textNode(" connects a model in Settings. Mention me again after that."),
];

export const staleModelReply = (member: ReplyMember) => [
  textNode("I can't reply until "),
  memberMention(member),
  textNode(" signs in to their model again in Settings. Mention me again after that."),
];

export const actionSucceededLine = (toolkitName: string) => `Made a change in ${toolkitName}.`;

export const actionUnknownLine = (toolkitName: string) =>
  `A change in ${toolkitName} may not have finished. Check ${toolkitName} before asking again.`;

interface ActionFailedLineOptions {
  readonly toolkitName: string;
  readonly category: ReplyActionFailureCategory;
  readonly member: ReplyMember;
}

export const actionFailedLine = ({ toolkitName, category, member }: ActionFailedLineOptions) =>
  Match.value(category).pipe(
    Match.when("not_connected", () => [
      textNode("Couldn't make the change because "),
      memberMention(member),
      textNode(` hasn't connected ${toolkitName}.`),
    ]),
    Match.when("no_permission", () => [
      textNode(
        `Couldn't make the change because the connection to ${toolkitName} doesn't have permission.`,
      ),
    ]),
    Match.when("rejected", () => [
      textNode(`Couldn't make the change because ${toolkitName} rejected it.`),
    ]),
    Match.when("timeout", () => [
      textNode(`Couldn't make the change because ${toolkitName} took too long.`),
    ]),
    Match.when("unknown", () => [textNode(`Couldn't make the change in ${toolkitName}.`)]),
    Match.exhaustive,
  );

export const rememberedLine = (circle: ReplyCircle, ending: MemoryLineEnding = ":") => [
  textNode("Remembered for everyone in "),
  circleMention(circle),
  textNode(ending),
];

export const forgotLine = (circle: ReplyCircle, ending: MemoryLineEnding = ":") => [
  textNode("Forgot this for everyone in "),
  circleMention(circle),
  textNode(ending),
];

export const memoryChangeFailedLine = (kind: MemoryChangeKind) =>
  Match.value(kind).pipe(
    Match.when("remember", () => "Couldn't remember that. Mention me to try again."),
    Match.when("forget", () => "Couldn't find anything matching that to forget."),
    Match.exhaustive,
  );
