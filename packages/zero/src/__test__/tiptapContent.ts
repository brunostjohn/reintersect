export const emptyContent = { type: "doc" as const, content: [] };

export const emptyParagraphContent = {
  type: "doc" as const,
  content: [{ type: "paragraph" }],
};

export const validParagraphContent = {
  type: "doc" as const,
  content: [{ type: "paragraph", content: [{ type: "text", text: "Hello world" }] }],
};

export const filePlaceholderContent = {
  type: "doc" as const,
  content: [
    { type: "paragraph", content: [{ type: "text", text: "Hello" }] },
    {
      type: "filePlaceholder",
      attrs: { id: "placeholder-1", title: "test.pdf", type: "application/pdf" },
    },
  ],
};

export const imagePlaceholderContent = {
  type: "doc" as const,
  content: [
    { type: "paragraph", content: [{ type: "text", text: "Hello" }] },
    {
      type: "imagePlaceholder",
      attrs: { id: "placeholder-1", title: "photo.png", type: "image/png" },
    },
  ],
};

export const createContentWithPersonMention = (memberId: string) => ({
  type: "doc" as const,
  content: [
    {
      type: "paragraph",
      content: [
        { type: "text", text: "Hello " },
        { type: "mention", attrs: { id: memberId, itemType: "person", text: memberId } },
      ],
    },
  ],
});

export const createContentWithFile = (fileId: string) => ({
  type: "doc" as const,
  content: [
    { type: "paragraph", content: [{ type: "text", text: "See attached" }] },
    {
      type: "file",
      attrs: { id: fileId, title: "test.pdf", size: 1024, type: "application/pdf" },
    },
  ],
});

export const createContentWithImage = (imageId: string) => ({
  type: "doc" as const,
  content: [
    { type: "paragraph", content: [{ type: "text", text: "Check this out" }] },
    { type: "image", attrs: { id: imageId, title: "photo.png", src: null } },
  ],
});

export const createContentWithFileAndImage = (fileId: string, imageId: string) => ({
  type: "doc" as const,
  content: [
    { type: "paragraph", content: [{ type: "text", text: "Files" }] },
    {
      type: "file",
      attrs: { id: fileId, title: "doc.pdf", size: 2048, type: "application/pdf" },
    },
    { type: "image", attrs: { id: imageId, title: "pic.png", src: null } },
  ],
});
