export const chatBody = (text: string) =>
  JSON.stringify({
    type: "doc",
    content: [{ type: "paragraph", content: [{ type: "text", text }] }],
  });

export const EMPTY_CHAT_BODY = JSON.stringify({ type: "doc", content: [{ type: "paragraph" }] });

export const MENTION_LINK_CHAT_BODY = JSON.stringify({
  type: "doc",
  content: [
    {
      type: "paragraph",
      content: [
        {
          type: "mention",
          attrs: {
            itemType: "person",
            id: "member-1",
            text: "Fabia",
            emoji: null,
            contextLabel: null,
          },
        },
        { type: "text", text: " the quote is in " },
        {
          type: "text",
          marks: [{ type: "link", attrs: { href: "https://northwind.com/quote" } }],
          text: "our pricing page",
        },
      ],
    },
  ],
});

export const MENTION_LINK_CHAT_TEXT =
  "@Fabia the quote is in [our pricing page](https://northwind.com/quote)";

export const BROKEN_CHAT_BODY = "plain words that are not a stored chat document";
