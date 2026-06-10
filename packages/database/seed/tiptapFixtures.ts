interface FormattedBlocksContentOptions {
  fileId: string;
  imageId: string;
}

export const formattedBlocksTitle = {
  type: "doc",
  content: [
    {
      type: "paragraph",
      content: [{ type: "text", text: "Formatted block examples" }],
    },
  ],
};

export const formattedBlocksContent = ({ fileId, imageId }: FormattedBlocksContentOptions) => ({
  type: "doc",
  content: [
    {
      type: "heading",
      attrs: { level: 1 },
      content: [{ type: "text", text: "Formatted content playground" }],
    },
    {
      type: "paragraph",
      content: [
        { type: "text", text: "This seeded post exercises " },
        { type: "text", marks: [{ type: "bold" }], text: "bold" },
        { type: "text", text: ", " },
        { type: "text", marks: [{ type: "italic" }], text: "italic" },
        { type: "text", text: ", " },
        { type: "text", marks: [{ type: "strike" }], text: "strike" },
        { type: "text", text: ", " },
        { type: "text", marks: [{ type: "code" }], text: "inline code" },
        { type: "text", text: ", and " },
        {
          type: "text",
          marks: [{ type: "link", attrs: { href: "https://reintersect.com", target: "_blank" } }],
          text: "links",
        },
        { type: "text", text: "." },
      ],
    },
    {
      type: "heading",
      attrs: { level: 2 },
      content: [{ type: "text", text: "Lists" }],
    },
    {
      type: "bulletList",
      content: [
        {
          type: "listItem",
          content: [{ type: "paragraph", content: [{ type: "text", text: "First bullet" }] }],
        },
        {
          type: "listItem",
          content: [{ type: "paragraph", content: [{ type: "text", text: "Second bullet" }] }],
        },
      ],
    },
    {
      type: "orderedList",
      attrs: { start: 1 },
      content: [
        {
          type: "listItem",
          content: [
            { type: "paragraph", content: [{ type: "text", text: "First numbered item" }] },
          ],
        },
        {
          type: "listItem",
          content: [
            { type: "paragraph", content: [{ type: "text", text: "Second numbered item" }] },
          ],
        },
      ],
    },
    {
      type: "blockquote",
      content: [
        {
          type: "paragraph",
          content: [{ type: "text", text: "A blockquote for testing quote styling." }],
        },
      ],
    },
    {
      type: "codeBlock",
      attrs: { language: "typescript" },
      content: [
        {
          type: "text",
          text: "const formatted = true;\nconsole.log({ formatted });",
        },
      ],
    },
    {
      type: "image",
      attrs: {
        id: imageId,
        src: "https://picsum.photos/id/237/1200/675",
        alt: "A seeded example image",
        title: "seeded-picsum-image.jpg",
        width: 1200,
        height: 675,
        blurhash: null,
      },
    },
    {
      type: "file",
      attrs: {
        id: fileId,
        title: "formatted-blocks-brief.pdf",
        type: "application/pdf",
        size: 245_760,
      },
    },
  ],
});

export const longFormTypographyTitle = {
  type: "doc",
  content: [
    {
      type: "paragraph",
      content: [{ type: "text", text: "Long-form typography sample" }],
    },
  ],
};

export const longFormTypographyContent = {
  type: "doc",
  content: [
    {
      type: "heading",
      attrs: { level: 1 },
      content: [{ type: "text", text: "Making long posts easier to read" }],
    },
    {
      type: "paragraph",
      content: [
        {
          type: "text",
          text: "This seeded post is deliberately longer than the usual test fixture so we can judge the reading rhythm in the real dashboard. The paragraphs should feel relaxed without becoming loose, with enough breathing room to make long posts easier to scan on the app surface.",
        },
      ],
    },
    {
      type: "paragraph",
      content: [
        {
          type: "text",
          text: "A good long-form post needs ",
        },
        {
          type: "text",
          marks: [{ type: "bold" }],
          text: "enough weight",
        },
        {
          type: "text",
          text: " for emphasis, ",
        },
        {
          type: "text",
          marks: [{ type: "italic" }],
          text: "a softer aside",
        },
        {
          type: "text",
          text: " when the sentence changes tone, ",
        },
        {
          type: "text",
          marks: [{ type: "underline" }],
          text: "a clearly underlined phrase",
        },
        {
          type: "text",
          text: ", and ",
        },
        {
          type: "text",
          marks: [{ type: "code" }],
          text: "inline code",
        },
        {
          type: "text",
          text: " that sits comfortably inside the sentence. It also needs clear section breaks, lists that hang cleanly, and code blocks that interrupt the text without making the whole post feel chopped into unrelated pieces.",
        },
      ],
    },
    {
      type: "heading",
      attrs: { level: 2 },
      content: [{ type: "text", text: "What to look for" }],
    },
    {
      type: "bulletList",
      content: [
        {
          type: "listItem",
          content: [
            {
              type: "paragraph",
              content: [
                {
                  type: "text",
                  text: "Bullets should have a comfortable indent and wrapped lines should align with the item text, not drift under the marker.",
                },
              ],
            },
          ],
        },
        {
          type: "listItem",
          content: [
            {
              type: "paragraph",
              content: [
                {
                  type: "text",
                  text: "Adjacent items should be distinct, but not so separated that a list stops reading as a single thought.",
                },
              ],
            },
          ],
        },
        {
          type: "listItem",
          content: [
            {
              type: "paragraph",
              content: [
                {
                  type: "text",
                  text: "The list should still feel compact enough to work inside replies, message previews, and dense dashboard surfaces.",
                },
              ],
            },
          ],
        },
      ],
    },
    {
      type: "blockquote",
      content: [
        {
          type: "paragraph",
          content: [
            {
              type: "text",
              text: "A quote should feel like a distinct voice without becoming a cramped, italicized wall of text.",
            },
          ],
        },
      ],
    },
    {
      type: "codeBlock",
      attrs: { language: "typescript" },
      content: [
        {
          type: "text",
          text: 'const typography = {\n  bodyLineHeight: 1.65,\n  paragraphGap: "0.75rem",\n  listItemGap: "0.375rem",\n};',
        },
      ],
    },
    {
      type: "paragraph",
      content: [
        {
          type: "text",
          text: "The code block above is placed in the middle of the post on purpose. The content after it should resume with the same calm cadence instead of feeling cramped against the block or disconnected from the section before it.",
        },
      ],
    },
    {
      type: "heading",
      attrs: { level: 3 },
      content: [{ type: "text", text: "Final pass" }],
    },
    {
      type: "paragraph",
      content: [
        {
          type: "text",
          text: "If this reads well, the main post view should feel noticeably easier on long essays while direct messages remain tighter through the compact heading mode. The goal is not decorative editorial typography; it is simply better rhythm, better bullets, and less glare.",
        },
      ],
    },
  ],
};
