import {
  AUSTIN_MEMBER_ID,
  BRUNO_MEMBER_ID,
  FABIA_MEMBER_ID,
  FRENS_TEAM_ID,
  testPostId,
} from "@reintersect/database/seedIds";

export const LOADTEST_THREAD_POST_ID = "loadtest-thread-post";

export const loadtestReplyId = (index: number) => `loadtest-thread-reply-${index}`;

export const seededRandom = (seed: number) => {
  const x = Math.sin(seed * 9999) * 10_000;
  return x - Math.floor(x);
};

export const picsumImageUrl = (index: number) =>
  `https://picsum.photos/seed/loadtest-${index % 200}/1200/675`;

export const picsumAvatarUrl = (index: number) =>
  `https://picsum.photos/seed/loadtest-avatar-${index % 70}/128/128`;

export const textDocument = (text: string) => ({
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text }] }],
});

export const personMention = (memberId: string, name: string) => ({
  type: "mention",
  attrs: { id: memberId, text: name, itemType: "person", emoji: null, contextLabel: null },
});

export const postMention = (index: number) => ({
  type: "mention",
  attrs: {
    id: testPostId(index),
    text: `Seeded frens post ${index}`,
    itemType: "post",
    emoji: "🧪",
    contextLabel: "Frens",
  },
});

export const circleMention = () => ({
  type: "mention",
  attrs: { id: FRENS_TEAM_ID, text: "Frens", itemType: "circle", emoji: "🧪", contextLabel: null },
});

export const mentionParagraph = (index: number, mentionCount: number) => {
  const people = [
    personMention(BRUNO_MEMBER_ID, "Bruno St John"),
    personMention(FABIA_MEMBER_ID, "Fabia Becaus"),
    personMention(AUSTIN_MEMBER_ID, "Austin Powers"),
  ];

  const nodes = Array.from({ length: mentionCount }, (_unused, slot) => {
    if (slot % 3 === 0) return postMention((index + slot) % 200);
    if (slot % 3 === 1) return circleMention();
    return people[slot % people.length];
  }).flatMap((mention) => [mention, { type: "text", text: " " }]);

  return { type: "paragraph", content: [{ type: "text", text: "cc " }, ...nodes] };
};

interface CodeBlockOptions {
  index: number;
  lines: number;
  prefix: string;
}

export const codeBlock = ({ index, lines, prefix }: CodeBlockOptions) => ({
  type: "codeBlock",
  attrs: { language: "typescript" },
  content: [
    {
      type: "text",
      text: Array.from(
        { length: lines },
        (_unused, line) => `const ${prefix}${line} = ${index} + ${line};`,
      ).join("\n"),
    },
  ],
});

export const imageNode = (index: number) => ({
  type: "image",
  attrs: {
    id: null,
    src: picsumImageUrl(index),
    alt: "load test image",
    title: `loadtest-${index}.jpg`,
    width: 1200,
    height: 675,
    blurhash: null,
  },
});

export const fileNode = (index: number) => ({
  type: "file",
  attrs: {
    id: null,
    title: `loadtest-${index}.pdf`,
    type: "application/pdf",
    size: 245_760,
  },
});
