import { Array } from "effect";

const paragraphDocument = (paragraphs: ReadonlyArray<string>) => ({
  type: "doc",
  content: Array.map(paragraphs, (text) => ({
    type: "paragraph",
    content: [{ type: "text", text }],
  })),
});

export const welcomePostTitle = (workspaceName: string) =>
  paragraphDocument([`Welcome to ${workspaceName}`]);

export const welcomePostContent = (workspaceName: string) =>
  paragraphDocument([
    `This is General, the circle everyone in ${workspaceName} is part of. Start a conversation here when the whole team should see it.`,
    "Reply to a conversation to discuss it. When a discussion is settled, resolve it and Reintersect turns it into a decision, with the reasoning kept alongside.",
    "You can hand work over from any conversation once your Claude or ChatGPT plan is connected.",
  ]);
