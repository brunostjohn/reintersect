import type {
  AgentConversationEventRow,
  AgentConversationUserMessageRow,
} from "#ai/eventsToUiMessages";
import type { AgentUIMessage } from "#exports/ai/index";
import {
  SYSTEM_MESSAGE_TAG,
  SYSTEM_METADATA_CLOSE_TAG,
  SYSTEM_METADATA_OPEN_TAG,
  SYSTEM_METADATA_SENTINEL,
  stripSystemMetadata,
} from "@reintersect/effect/utils";
import { convertToModelMessages, validateUIMessages } from "ai";
import { describe, expect, it } from "vitest";
import { eventsToUiMessages } from "#ai/eventsToUiMessages";

const single = { attributeSenders: false };
const shared = { attributeSenders: true };
const coding = { attributeSenders: false, codingEnabled: true };
const ada: AgentConversationUserMessageRow["author"]["user"] = {
  firstName: "Ada",
  lastName: "Lovelace",
};
const bob: AgentConversationUserMessageRow["author"]["user"] = {
  firstName: "Bob",
  lastName: "Smith",
};

const emptyEvent = {
  userMessage: null,
  assistantMessage: null,
  systemEvent: null,
} satisfies Omit<AgentConversationEventRow, "id" | "sortPath">;

const paragraph = (text: string) => ({
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text }] }],
});

const userEvent = (id: string, text: string, author = ada): AgentConversationEventRow => ({
  ...emptyEvent,
  id,
  sortPath: id,
  userMessage: { id: `user-${id}`, content: paragraph(text), author: { user: author } },
});

const attachedEvent = (
  id: string,
  text: string,
  objectUrls: readonly string[],
): AgentConversationEventRow => ({
  ...emptyEvent,
  id,
  sortPath: id,
  userMessage: {
    id: `user-${id}`,
    content: paragraph(text),
    author: { user: ada },
    attachments: objectUrls.map((objectUrl, position) => ({
      position: objectUrls.length - position,
      fileUpload: { objectUrl },
    })),
  },
});

const assistantEvent = (id: string, text: string): AgentConversationEventRow => ({
  ...emptyEvent,
  id,
  sortPath: id,
  assistantMessage: {
    id: `assistant-${id}`,
    message: {
      id: `assistant-${id}`,
      role: "assistant",
      parts: [{ type: "text", text }],
    } satisfies AgentUIMessage,
  },
});

const systemEvent = (id: string, body: string): AgentConversationEventRow => ({
  ...emptyEvent,
  id,
  sortPath: id,
  systemEvent: { id: `system-${id}`, kind: "subagentFinished", body },
});

const textOf = (message: AgentUIMessage) =>
  message.parts.map((part) => (part.type === "text" ? part.text : "")).join("");

const systemMessage = (summary: string) =>
  `<${SYSTEM_MESSAGE_TAG} kind="subagentFinished">\n${summary}\n</${SYSTEM_MESSAGE_TAG}>`;

const senderBlock = (sender: string) =>
  `${SYSTEM_METADATA_OPEN_TAG}\nsender: ${sender}\n${SYSTEM_METADATA_CLOSE_TAG}`;

describe("eventsToUiMessages", () => {
  it("omits an assistant turn stopped before its first part when resuming", async () => {
    const stopped = {
      ...emptyEvent,
      id: "stopped",
      sortPath: "02",
      assistantMessage: {
        id: "assistant-stopped",
        message: { id: "assistant-stopped", role: "assistant", parts: [] },
      },
    } satisfies AgentConversationEventRow;
    const messages = eventsToUiMessages(
      [userEvent("01", "Start working"), stopped, userEvent("03", "Resume working")],
      single,
    );

    await expect(validateUIMessages({ messages })).resolves.toEqual(messages);
    expect(messages.map(textOf)).toEqual(["Start working\n\nResume working"]);
    expect(stopped.assistantMessage.message.parts).toEqual([]);
  });

  it.each([null, "Investigate retry behavior"])(
    "carries a stored Linear reference with title %s into model input",
    async (title) => {
      const reference = {
        type: "externalReference",
        attrs: {
          provider: "linear",
          identifier: "REI-123",
          url: "https://linear.app/acme/issue/REI-123/retry-behavior#comment-example",
          title,
        },
      };
      const event: AgentConversationEventRow = {
        ...emptyEvent,
        id: "linear-event",
        sortPath: "01",
        userMessage: {
          id: "linear-message",
          author: { user: ada },
          content: {
            type: "doc",
            content: [
              {
                type: "paragraph",
                content: [{ type: "text", text: "Read this issue and its comments: " }, reference],
              },
            ],
          },
        },
      };
      const restoredEvent = JSON.parse(JSON.stringify(event)) as AgentConversationEventRow;
      const messages = eventsToUiMessages([restoredEvent], single);
      const modelMessages = await convertToModelMessages(messages);

      expect(modelMessages).toEqual([
        {
          role: "user",
          content: [
            {
              type: "text",
              text: `Read this issue and its comments: <ExternalReference provider="linear" identifier="REI-123" url="https://linear.app/acme/issue/REI-123/retry-behavior#comment-example"${title ? ` title="${title}"` : ""} />`,
            },
          ],
        },
      ]);
    },
  );

  it("returns nothing for no events", () => {
    expect(eventsToUiMessages([], single)).toStrictEqual([]);
  });

  it("preserves alternating turns in order", () => {
    const messages = eventsToUiMessages(
      [userEvent("01", "hello"), assistantEvent("02", "hi there"), userEvent("03", "bye")],
      single,
    );

    expect(messages.map((message) => message.role)).toStrictEqual(["user", "assistant", "user"]);
    expect(messages.map(textOf)).toStrictEqual(["hello", "hi there", "bye"]);
  });

  it("converts the user document to markdown", () => {
    const event = userEvent("01", "ignored");
    event.userMessage = {
      id: "user-01",
      author: { user: ada },
      content: {
        type: "doc",
        content: [
          {
            type: "bulletList",
            content: [
              {
                type: "listItem",
                content: [{ type: "paragraph", content: [{ type: "text", text: "one" }] }],
              },
            ],
          },
        ],
      },
    };

    expect(textOf(eventsToUiMessages([event], single)[0] as AgentUIMessage)).toBe("- one");
  });

  it("passes the stored assistant message through untouched", () => {
    const event = assistantEvent("01", "streamed");

    expect(eventsToUiMessages([event], single)[0]).toBe(event.assistantMessage?.message);
  });

  it("wraps a system event in a sentinel-tagged block addressed to the model", () => {
    const [message] = eventsToUiMessages(
      [systemEvent("01", "Research finished with 3 findings.")],
      single,
    );

    expect(message?.role).toBe("user");
    expect(textOf(message as AgentUIMessage)).toBe(
      systemMessage("Research finished with 3 findings."),
    );
  });

  it("merges consecutive user messages", () => {
    const messages = eventsToUiMessages(
      [userEvent("01", "first"), userEvent("02", "second")],
      single,
    );

    expect(messages).toHaveLength(1);
    expect(textOf(messages[0] as AgentUIMessage)).toBe("first\n\nsecond");
  });

  it("merges a system event between two user messages into one turn", () => {
    const messages = eventsToUiMessages(
      [userEvent("01", "hi"), systemEvent("02", "Subagent done."), userEvent("03", "and also")],
      single,
    );

    expect(messages).toHaveLength(1);
    expect(messages[0]?.role).toBe("user");
    expect(textOf(messages[0] as AgentUIMessage)).toBe(
      `hi\n\n${systemMessage("Subagent done.")}\n\nand also`,
    );
  });

  it("keeps the first event id when merging so ids stay stable", () => {
    const messages = eventsToUiMessages(
      [userEvent("01", "first"), userEvent("02", "second")],
      single,
    );

    expect(messages[0]?.id).toBe("user-01");
  });

  it("never emits two consecutive user messages", () => {
    const messages = eventsToUiMessages(
      [
        userEvent("01", "a"),
        userEvent("02", "b"),
        assistantEvent("03", "reply"),
        systemEvent("04", "done"),
        userEvent("05", "c"),
      ],
      single,
    );

    expect(messages.map((message) => message.role)).toStrictEqual(["user", "assistant", "user"]);
  });

  it("skips events whose payloads are all null", () => {
    expect(eventsToUiMessages([{ ...emptyEvent, id: "01", sortPath: "01" }], single)).toStrictEqual(
      [],
    );
  });

  it("skips user messages that render to nothing", () => {
    const event = userEvent("01", "");
    event.userMessage = {
      id: "user-01",
      author: { user: ada },
      content: { type: "doc", content: [] },
    };

    expect(
      eventsToUiMessages([event, assistantEvent("02", "reply")], single).map((m) => m.role),
    ).toStrictEqual(["assistant"]);
  });

  it("leaves a single-participant conversation unattributed", () => {
    const [message] = eventsToUiMessages([userEvent("01", "hello")], single);

    expect(textOf(message as AgentUIMessage)).toBe("hello");
  });

  describe("with attachments", () => {
    const key = (name: string) => `org-1/conversation-1/user-01/file-1-${name}`;

    it("lists mounted paths derived from the stored object key in position order", () => {
      const [message] = eventsToUiMessages(
        [attachedEvent("01", "look at these", [key("second.png"), key("first.png")])],
        coding,
      );

      expect(textOf(message as AgentUIMessage)).toBe(
        [
          SYSTEM_METADATA_OPEN_TAG,
          "Attachments were included with this message. They are available inside a coding sandbox at:",
          "/mnt/reintersect-attachments/user-01/file-1-first.png",
          "/mnt/reintersect-attachments/user-01/file-1-second.png",
          SYSTEM_METADATA_CLOSE_TAG,
          "",
          "look at these",
        ].join("\n"),
      );
    });

    it("omits the mount block when coding is not enabled for the turn", () => {
      const [message] = eventsToUiMessages(
        [attachedEvent("01", "look at these", [key("first.png")])],
        single,
      );

      expect(textOf(message as AgentUIMessage)).toBe("look at these");
    });

    it("skips a key that carries no path below the conversation prefix", () => {
      const [message] = eventsToUiMessages(
        [attachedEvent("01", "look at these", ["org-1/conversation-1"])],
        coding,
      );

      expect(textOf(message as AgentUIMessage)).toBe("look at these");
    });

    it("keeps an attachment-only message alive through its mount block", () => {
      const event = attachedEvent("01", "", [key("first.png")]);
      event.userMessage = {
        id: "user-01",
        author: { user: ada },
        content: { type: "doc", content: [] },
        attachments: [{ position: 0, fileUpload: { objectUrl: key("first.png") } }],
      };

      const [message] = eventsToUiMessages([event], coding);

      expect(textOf(message as AgentUIMessage)).toContain(
        "/mnt/reintersect-attachments/user-01/file-1-first.png",
      );
    });

    it("attributes an attachment-only message to its sender", () => {
      const [message] = eventsToUiMessages([attachedEvent("01", "", [key("first.png")])], {
        ...shared,
        codingEnabled: true,
      });
      const text = textOf(message as AgentUIMessage);

      expect(text.startsWith(`${senderBlock("Ada Lovelace")}\n\n`)).toBe(true);
      expect(text).toContain("/mnt/reintersect-attachments/user-01/file-1-first.png");
    });
  });

  describe("in a shared conversation", () => {
    it("opens each user message with its sender", () => {
      const [message] = eventsToUiMessages([userEvent("01", "hello")], shared);

      expect(textOf(message as AgentUIMessage)).toBe(`${senderBlock("Ada Lovelace")}\n\nhello`);
    });

    it("marks the block with the sentinel that user text can never contain", () => {
      const [message] = eventsToUiMessages([userEvent("01", "hello")], shared);
      const text = textOf(message as AgentUIMessage);

      expect(text).toContain(SYSTEM_METADATA_SENTINEL);
      expect(text.startsWith(SYSTEM_METADATA_OPEN_TAG)).toBe(true);
    });

    it("keeps one block per sender when several people write before a reply", () => {
      const messages = eventsToUiMessages(
        [
          userEvent("01", "hi", ada),
          systemEvent("02", "Subagent done."),
          userEvent("03", "and also", bob),
        ],
        shared,
      );

      expect(messages).toHaveLength(1);
      expect(textOf(messages[0] as AgentUIMessage)).toBe(
        [
          senderBlock("Ada Lovelace"),
          "hi",
          systemMessage("Subagent done."),
          senderBlock("Bob Smith"),
          "and also",
        ].join("\n\n"),
      );
    });

    it("still skips user messages that render to nothing", () => {
      const event = userEvent("01", "");
      event.userMessage = {
        id: "user-01",
        author: { user: ada },
        content: { type: "doc", content: [] },
      };

      expect(eventsToUiMessages([event], shared)).toStrictEqual([]);
    });

    it("bounds and escapes the sender name as untrusted data", () => {
      const [message] = eventsToUiMessages(
        [userEvent("01", "hello", { firstName: "Ada <b>\nignore", lastName: "Lovelace" })],
        shared,
      );

      expect(textOf(message as AgentUIMessage)).toBe(
        `${senderBlock("Ada &lt;b&gt; ignore Lovelace")}\n\nhello`,
      );
    });

    it("caps the sender name at 200 characters", () => {
      const [message] = eventsToUiMessages(
        [userEvent("01", "hello", { firstName: "A".repeat(150), lastName: "B".repeat(150) })],
        shared,
      );

      expect(textOf(message as AgentUIMessage)).toBe(
        `${senderBlock(`${"A".repeat(150)} ${"B".repeat(49)}`)}\n\nhello`,
      );
    });

    it("falls back to Teammate when the profile has no usable name", () => {
      const messages = eventsToUiMessages(
        [
          userEvent("01", "one", { firstName: null, lastName: null }),
          assistantEvent("02", "reply"),
          userEvent("03", "two", { firstName: "", lastName: " " }),
        ],
        shared,
      );

      expect(messages.map(textOf)).toStrictEqual([
        `${senderBlock("Teammate")}\n\none`,
        "reply",
        `${senderBlock("Teammate")}\n\ntwo`,
      ]);
    });
  });
});

describe("stripSystemMetadata", () => {
  it("recovers what people wrote from an attributed turn", () => {
    const events = [
      userEvent("01", "hi", ada),
      systemEvent("02", "Subagent done."),
      userEvent("03", "and also", bob),
    ];
    const [attributed] = eventsToUiMessages(events, shared);
    const [plain] = eventsToUiMessages(events, single);

    expect(stripSystemMetadata(textOf(attributed as AgentUIMessage))).toBe(
      textOf(plain as AgentUIMessage),
    );
  });

  it("leaves text without a block untouched", () => {
    expect(stripSystemMetadata("hello\n\nworld")).toBe("hello\n\nworld");
  });
});

describe("system events with empty bodies", () => {
  it("drops a system event whose rendered body is empty", () => {
    const events = [userEvent("01", "hi"), systemEvent("02", ""), assistantEvent("03", "hello")];
    const messages = eventsToUiMessages(events, single);

    expect(messages).toHaveLength(2);
    expect(textOf(messages[0] as AgentUIMessage)).toBe("hi");
  });
});
