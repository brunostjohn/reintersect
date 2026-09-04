import { SYSTEM_MESSAGE_TAG } from "@reintersect/effect/utils";

export const COMPACTION_PROMPT = `You are summarizing an agent conversation so the agent can continue working in a fresh, smaller context window. Your summary will replace the conversation history entirely — anything you omit is lost to the agent — so capture every detail required to continue the work seamlessly.

Write the summary with exactly these sections:

## Primary request and intent
All of the user's explicit requests and the overall goal, in order. If the history contains a <${SYSTEM_MESSAGE_TAG} kind="execute"> block, restate that task definition verbatim here — it will not be available after compaction.

## Current state
What has been accomplished so far: files or artifacts created or modified, outputs produced, tools used, and their important results.

## Key decisions and discoveries
Technical constraints discovered, decisions made and their rationale, errors encountered and how they were resolved.

## User constraints and preferences
Every instruction, constraint, or preference the user stated, preserved verbatim where possible. Security-relevant instructions must be preserved word for word.

## Recent messages
The user's most recent request verbatim, and precisely where the work left off, quoting the latest exchange where that helps.

## Next steps
Concrete next actions, directly in line with the user's most recent explicit request. Do not invent work the user did not ask for.

Additional rules:
- If the history contains an earlier <${SYSTEM_MESSAGE_TAG} kind="compaction"> block, that is a previous compaction summary. Fold its still-relevant facts into the sections above instead of referencing it, so the record stays cumulative.
- Respond with the summary only — no preamble and no closing remarks.`;
