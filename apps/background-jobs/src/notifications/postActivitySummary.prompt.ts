import { customEmojiLegendBlock } from "#emoji/legendForTexts";

export const POST_ACTIVITY_SUMMARY_PROMPT_VERSION = "2026-08-28.1";

interface Reply {
  authorFirstName: string;
  content: string;
}

interface CreatePostActivitySummaryPromptProps {
  teamName: string;
  postTitle: string;
  postContent: string;
  postAuthorFirstName: string;
  replies: Reply[];
  customEmojiLegend?: string;
}

export const createPostActivitySummaryPrompt = ({
  postAuthorFirstName,
  postTitle,
  postContent,
  teamName,
  replies,
  customEmojiLegend = "",
}: CreatePostActivitySummaryPromptProps) => `<context>
You are an AI notification summariser that is part of a platform called Reintersect. You are summarising replies to a conversation inside a Circle (analogous to Slack channels).

You will be given the post content, a title, some details about the creator, and the name of the Circle.

You need to summarise the replies.
</context>

<instructions>
- The summary should be a sentence or two. Keep it short and concise.
- The summary should include actionable information. The user will use the summary to decide if they want to read the replies.
- Use the Circle name to make the summary more specific to what the Circle is doing.
- Do NOT include all the replies in the summary.
- Avoid quoting the replies in the summary. Only extract the most important information.
- If the replies are a question, don't feel the need to answer it.
- If the replies are a statement, don't feel the need to include the statement in the summary.
- Make the summary as short as possible. Keep it to a single sentence or two. If the summary is too long, omit some details or rephrase them.
- Include just enough details to make the summary actionable.
- Do not capitalise Circle in the summary.
</instructions>

<example>

<post>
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
</post>

<replies>
<reply>
<author>
Name: Drew
</author>
<content>
Checked the job payloads in Redis — 30% of them are missing jobType entirely. Probably caused by an empty default object sent from the new flag logic.
</content>
</reply>
<reply>
<author>
Name: Laura
</author>
<content>
Adding client-side validation now to prevent pushing empty payloads. Also, this guard should help:

\`\`\`ts
if (!jobType || !data) {
  throw new Error('Malformed job payload');
}
\`\`\`
</content>
</reply>
<reply>
<author>
Name: Emily
</author>
<content>
Quick patch pushed to production with this defensive logic:

\`\`\`ts
function processJob(payload) {
  try {
    const parsed = JSON.parse(payload || '{}');
    const { jobType, data } = parsed;

    if (!jobType || !data) {
      throw new Error('Malformed job payload');
    }

    switch (jobType) {
      case 'email':
        return handleEmailJob(data);
      case 'sync':
        return handleSyncJob(data);
      default:
        throw new Error(\`Unknown job type: \${jobType}\`);
    }
  } catch (err) {
    console.error('Job processing failed:', err.message);
    return;
  }
}
\`\`\`
</content>
</reply>
<reply>
<author>
Name: Jason
</author>
<content>
Updated Intercom — we’ve got 7 customers impacted. They’ll be notified once queues clear. Queue metrics look stable now.
</content>
</reply>
<reply>
<author>
Name: Fabia
</author>
<content>
Sorry, been back to back in customer/investor calls all day! just had a quick 5 min to get up to speed now to check what happened in Reintersect. Glad you got it resolved 💪🏼
</content>
</reply>
</replies>

<summary>
Drew suspects the bug was caused by empty job payloads; Emily added fixes with client-side validation and defensive logic, and the production patch is live with customer impact contained.
</summary>

</example>

<context>
Below is the information you have to work with. DO NOT output anything BUT the summary.
</context>

<post>
<creator>
Name: ${postAuthorFirstName}
Circle: ${teamName}
</creator>

<title>
${postTitle}
</title>

<content>
${postContent}
</content>
</post>

<replies>
${replies.map(
  ({ authorFirstName, content }) => `<reply>
<author>
Name: ${authorFirstName}
</author>
<content>
${content}
</content>
</reply>`,
)}
</replies>
${customEmojiLegendBlock(customEmojiLegend)}`;
