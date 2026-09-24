import { describe, expect, it } from "vitest";
import { getNotificationVisual } from "./notificationVisual";

describe("getNotificationVisual", () => {
  it("normalizes post activity authors", () => {
    expect(
      getNotificationVisual({
        avatar: null,
        data: {
          workflow: "new-post-activity",
          workflowVariant: "multiple",
          replyAuthors: [
            { id: "member-1", firstName: "James", avatar: null },
            {
              id: "member-2",
              firstName: "Brendan",
              avatar: "https://example.com/avatar.png",
            },
          ],
        },
      }),
    ).toEqual({
      notificationAvatar: undefined,
      replyAuthors: [
        { id: "member-1", name: "James", avatar: undefined },
        { id: "member-2", name: "Brendan", avatar: "https://example.com/avatar.png" },
      ],
      workflow: "new-post-activity",
      workflowVariant: "multiple",
    });
  });

  it("uses a digested reply author's avatar", () => {
    expect(
      getNotificationVisual({
        avatar: null,
        data: {
          workflow: "new-post-activity",
          replyAuthors: [
            {
              id: "member-1",
              firstName: "Bruno",
              avatar: "https://example.com/avatar.png",
            },
          ],
        },
      }),
    ).toEqual({
      notificationAvatar: undefined,
      replyAuthors: [
        {
          id: "member-1",
          name: "Bruno",
          avatar: "https://example.com/avatar.png",
        },
      ],
      workflow: "new-post-activity",
      workflowVariant: undefined,
    });
  });

  it("normalizes a single activity author", () => {
    expect(
      getNotificationVisual({
        avatar: null,
        data: {
          workflow: "new-post-activity",
          replyAuthors: [
            {
              id: "member-1",
              firstName: "James",
              lastName: "Example",
              avatar: "https://example.com/avatar.png",
            },
          ],
        },
      }).replyAuthors,
    ).toEqual([
      {
        id: "member-1",
        name: "James Example",
        avatar: "https://example.com/avatar.png",
      },
    ]);
  });

  it("preserves an author without an avatar for the Facehash fallback", () => {
    expect(
      getNotificationVisual({
        avatar: null,
        data: {
          workflow: "new-post-activity",
          replyAuthors: [{ id: "member-1", firstName: "James", avatar: null }],
        },
      }),
    ).toEqual({
      notificationAvatar: undefined,
      replyAuthors: [{ id: "member-1", name: "James", avatar: undefined }],
      workflow: "new-post-activity",
      workflowVariant: undefined,
    });
  });

  it("preserves total author cardinality when some avatars are missing", () => {
    expect(
      getNotificationVisual({
        avatar: null,
        data: {
          workflow: "new-post-activity",
          replyAuthors: [
            { id: "member-1", firstName: "James", avatar: null },
            {
              id: "member-2",
              firstName: "Brendan",
              avatar: "https://example.com/avatar.png",
            },
          ],
        },
      }),
    ).toEqual({
      notificationAvatar: undefined,
      replyAuthors: [
        { id: "member-1", name: "James", avatar: undefined },
        { id: "member-2", name: "Brendan", avatar: "https://example.com/avatar.png" },
      ],
      workflow: "new-post-activity",
      workflowVariant: undefined,
    });
  });

  it("treats an empty avatar as missing without dropping the author", () => {
    expect(
      getNotificationVisual({
        avatar: null,
        data: {
          workflow: "new-post-activity",
          replyAuthors: [{ id: "member-1", firstName: "Bruno", avatar: "" }],
        },
      }).replyAuthors,
    ).toEqual([{ id: "member-1", name: "Bruno", avatar: undefined }]);
  });
});
