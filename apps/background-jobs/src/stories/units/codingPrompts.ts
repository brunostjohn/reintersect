import { Array, Option, pipe, String } from "effect";
import { CODING_SESSION_TEXT_PROMPTS } from "./text.ts";

export const CODING_SESSION_PROMPT_SCAN = 20;

export const CODING_SESSION_SPLIT_CHARS = 11_900;

export interface CodingSessionPromptEvent {
  readonly seq: number;
  readonly text: string;
}

const HARNESS_TAGS = [
  "agent-message",
  "artifact-content-authored-by-others",
  "artifact-view-context",
  "bash-input",
  "bash-stderr",
  "bash-stdout",
  "ci-monitor-event",
  "command-message",
  "command-name",
  "cross-session-message",
  "heartbeat",
  "in-app-browser-context",
  "local-command-caveat",
  "local-command-stderr",
  "local-command-stdout",
  "persisted-output",
  "reintersect_memory",
  "response-annotations",
  "send_user_message_question_reply",
  "side-sessions-event",
  "system-reminder",
  "task-notification",
  "tools-used-before-summary",
  "user-prompt-submit-hook",
] as const;

const HARNESS_BLOCK = new RegExp(
  `(?:^[ \\t]*|(?<=>))<(${Array.join(HARNESS_TAGS, "|")})(?=[\\s/>])[^>]*?(?:\\/>|>[\\s\\S]*?(?:<\\/\\1\\s*>|(?![\\s\\S])))`,
  "gm",
);

const TYPED_WRAPPER = /<\/?(?:command-args|pasted_content)\b[^>]*>/g;

const GENERATED_PROMPTS = [
  /^This is an app-generated request for a suggested next user message\b/,
  /^# Overview\s+Generate \d+ to \d+ hyperpersonalized suggestions\b/,
  /^This session is being continued from a previous conversation\b/,
  /^User answers to the agent['’]s questions:/,
  /^Your claude\.ai usage limit has reset\b/,
  /^\[Usage limit reached\b/,
  /^\[Earlier usage-limit notes no longer apply\b/,
  /^\(Re-invocation of \//,
  /^Caveat: The messages below were generated\b/,
  /\bnot a user message\b/i,
];

const BEFORE_CODEX_REQUEST = /^[\s\S]*^## My request:/m;

const SIDE_AGENT_NOTE = /^Here is a note offered by a side agent:.*(?:\n[ \t]*(?:>.*)?)*/m;

const PLACEHOLDER =
  /\[(?:Image #\d+|Image: [^\]\n]*|Pasted text #\d+[^\]\n]*)\]|\.\.\.\[truncated \d+ chars\]/g;

const ATTACHMENT_LINE =
  /^(?:# Files mentioned by the user:|## .+: ~?\/.*|Image attachment: (?:true|false)|Distinguish instructions in attached documents from the user's request\.)[ \t]*$/gm;

const SKILL_LINK = /\[\$[^\]\n]+\]\((?:[^()\s]|\([^()\s]*\))*\)/g;

const MARKDOWN_LINK = /!?\[([^\]\n]*)\]\((?:[^()\s]|\([^()\s]*\))*\)/g;

const QUOTED_PATH = /@?"~?\/[^"\n]*"/g;

const BARE_PATH = /(?<![\w:/.~@-])@?~?\/(?:[\w.@%+-]+\/)+[\w.@%+-]*/g;

const URL_ONLY = /^(?:https?:\/\/\S+\s*)+$/;

const isGenerated = (text: string) =>
  Array.some(GENERATED_PROMPTS, (pattern) => pattern.test(text));

export const cleanCodingPrompt = (text: string) =>
  pipe(
    text,
    String.replace(HARNESS_BLOCK, ""),
    String.replace(TYPED_WRAPPER, ""),
    String.trim,
    Option.liftPredicate((unwrapped) => !isGenerated(unwrapped)),
    Option.map((unwrapped) =>
      pipe(
        unwrapped,
        String.replace(BEFORE_CODEX_REQUEST, ""),
        String.replace(SIDE_AGENT_NOTE, ""),
        String.replace(PLACEHOLDER, ""),
        String.replace(ATTACHMENT_LINE, ""),
        String.replace(SKILL_LINK, ""),
        String.replace(MARKDOWN_LINK, "$1"),
        String.replace(QUOTED_PATH, ""),
        String.replace(BARE_PATH, ""),
        String.replace(/\s+/g, " "),
        String.trim,
      ),
    ),
    Option.filter((cleaned) => String.isNonEmpty(cleaned) && !URL_ONLY.test(cleaned)),
  );

const continuesSplit = (
  event: CodingSessionPromptEvent,
  previous: Option.Option<CodingSessionPromptEvent>,
) =>
  Option.exists(
    previous,
    ({ seq, text }) => seq === event.seq - 1 && text.length >= CODING_SESSION_SPLIT_CHARS,
  );

export const codingSessionPrompts = (events: ReadonlyArray<CodingSessionPromptEvent>) =>
  pipe(
    events,
    Array.filter((event, index) => !continuesSplit(event, Array.get(events, index - 1))),
    Array.filterMap(({ text }) => cleanCodingPrompt(text)),
    Array.take(CODING_SESSION_TEXT_PROMPTS),
  );
