import { Array } from "effect";

const paragraphDocument = (paragraphs: ReadonlyArray<string>) => ({
  type: "doc",
  content: Array.map(paragraphs, (text) => ({
    type: "paragraph",
    content: [{ type: "text", text }],
  })),
});

export const welcomeTitleText = (workspaceName: string) => `Welcome to ${workspaceName}`;

export const welcomePostTitle = (workspaceName: string) =>
  paragraphDocument([welcomeTitleText(workspaceName)]);

export const welcomePostContent = (workspaceName: string) =>
  paragraphDocument([
    `This is General, the circle everyone in ${workspaceName} is part of. Start a conversation here when the whole team should see it.`,
    "Reply to a conversation to discuss it. When a discussion is settled, resolve it and Reintersect turns it into a decision, with the reasoning kept alongside.",
    "You can hand work over from any conversation once your Claude or ChatGPT plan is connected.",
  ]);

export const welcomeChatMessageContent = (workspaceName: string) =>
  paragraphDocument([
    `Welcome to ${workspaceName}! This is General, the circle everyone here is part of.`,
    "Chat here the way you would anywhere else. I'll sort messages into conversations and give each one a status, so nobody has to scroll back to see where things stand.",
    "When a conversation lands on an answer, make it a decision and the reasoning stays with it. Once your Claude or ChatGPT plan is connected, you can hand work over from any conversation too.",
  ]);
