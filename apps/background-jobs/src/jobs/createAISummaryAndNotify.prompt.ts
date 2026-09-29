import type { ProseViolation } from "#voice/check";
import { Array, Option } from "effect";
import { customEmojiLegendBlock } from "#emoji/legendForTexts";
import { proseFeedback } from "#voice/check";
import { AI_WORDS } from "#voice/rules";

export const POST_SUMMARY_PROMPT_VERSION = "2026-08-28.1";
export const POST_TITLE_PROMPT_VERSION = "2026-09-29.1";

interface CreateAISummaryPromptProps {
  userName: string;
  teamName: string;
  customEmojiLegend?: string;
}

export const createAISummaryPrompt = (
  contentMarkdown: string,
  titleMarkdown: string,
  { userName, teamName, customEmojiLegend = "" }: CreateAISummaryPromptProps,
) => `<context>
You are an AI content summariser that is part of a platform called Reintersect. You are summarising a post (which we call a Conversation) that is part of a Circle (analogous to Slack channels).

You are given a content, a title, some details about the creator, and the name of the Circle.

You need to summarise the content.
</context>

<instructions>
- The summary should be a sentence or two. Keep it short and concise.
- The summary should include actionable information.
- Use the Circle name to make the summary more specific to what the Circle is doing.
- The content and title are in markdown format.
- Do not include any other text than the summary.
- Below is an example of a summary. Use it as a reference.
- Prefer to use the creator's first name in the summary.
- Don't feel the need to include _all_ the details in the summary. You can omit some details if they are not relevant to the summary. If they would make the summary too long, omit them or rephrase them.
- If the content is a question, don't feel the need to answer it.
- If the content is a statement, don't feel the need to include the statement in the summary.
- Make the summary as short as possible. Keep it to a single sentence or two.
- Include just enough details to make the summary actionable.
- Do not capitalise Circle in the summary.
</instructions>

<example>

<creator>
Name: Emily
Circle: Engineering
</creator>

<title>
Fire Emoji Incident Report - Job Queue Blocked (Serialization Bug)
</title>

<content>
Background workers are **stuck retrying** failed jobs due to a bad task serialisation bug.

Here’s what we know so far:
- Triggered by a malformed payload from a feature flag change
- GitHub Actions and tests passed, but the code blew up on deserialization
- Logs: Error: Cannot read properties of undefined (reading 'jobType')
- Code snap (last commit): [Link Emoji Github PR #248](https://github.com/reintersect/reintersect/pull/248)

Here's the problematic function from jobProcessor.js:
\`\`\`javascript
// Existing code in background worker
function processJob(payload) {
  const { jobType, data } = JSON.parse(payload);

  switch (jobType) {
    case 'email':
      return handleEmailJob(data);
    case 'sync':
      return handleSyncJob(data);
    default:
      throw new Error(\`Unknown job type: \${jobType}\`);
  }
}
\`\`\`
Workers restarted manually, but the queue is still jammed. Need help digging.
</content>

<summary>
Emily is reporting an incident with the background workers. They are stuck retrying failed jobs due to a bad task serialisation bug. She is asking for help.
</summary>

</example>

<context>
Below is the content and title of the post. This is the information you have to work with. DO NOT output anything BUT the summary.
</context>

<creator>
Name: ${userName}
Circle: ${teamName}
</creator>

<title>
${titleMarkdown}
</title>

<content>
${contentMarkdown}
</content>
${customEmojiLegendBlock(customEmojiLegend)}`;

interface SummaryTitleCorrection {
  readonly previousTitle: string;
  readonly violations: ReadonlyArray<ProseViolation>;
}

const titleCorrection = (correction: Option.Option<SummaryTitleCorrection>) =>
  Option.match(correction, {
    onNone: () => "",
    onSome: ({ previousTitle, violations }) => `
<correction>
Your previous title was ${JSON.stringify(previousTitle)}. It broke these rules:
${proseFeedback(violations)}
Write a new title that follows every rule.
</correction>
`,
  });

interface CreateAISummaryTitlePromptOptions {
  readonly titleMarkdown: string;
  readonly contentSummary: string;
  readonly correction: Option.Option<SummaryTitleCorrection>;
}

export const createAISummaryTitlePrompt = ({
  titleMarkdown,
  contentSummary,
  correction,
}: CreateAISummaryTitlePromptOptions) => `<context>
You are an AI content summariser.

You are given a title and a summary.

You need to improve the title.
</context>

<instructions>
- The title is one short line of plain text that names the actual subject: the system, the bug, the plan or the decision.
- Make the title more specific to the content, and prefer words the title and the summary already use.
- Write it in sentence case, the way a teammate would title the conversation.
- No trailing period, no quotes around the title and no prefix such as "Title:".
- No em dash, en dash, spaced hyphen or double hyphen used as a dash. Use a comma or reword it.
- No "not X but Y" or "X, not Y" contrast and no colon that stages a reveal such as "Shipping: the story".
- No emoji unless the original title has one.
- No marketing tone, and none of these words: ${Array.join(AI_WORDS, ", ")}.
- Do not include any other text than the title.
</instructions>

<example>

<summary>
Emily is reporting an incident with the background workers. They are stuck retrying failed jobs due to a bad task serialisation bug. She is asking for help.
</summary>

<title>
Incident Report Job Queue Blocked (Serialization Bug)
</title>

<betterTitle>
Job queue blocked by a serialization bug
</betterTitle>

</example>

<context>
Below is the summary and title of the post. This is the information you have to work with. DO NOT output anything BUT the better title.
</context>

<summary>
${contentSummary}
</summary>

<title>
${titleMarkdown}
</title>
${titleCorrection(correction)}`;
