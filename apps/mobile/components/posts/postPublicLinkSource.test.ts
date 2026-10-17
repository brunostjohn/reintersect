/// <reference types="jest" />

import { postPublicLinkSource } from "./postPublicLinkSource";

jest.mock("@reintersect/zero/helpers", () =>
  jest.requireActual("../../../../packages/zero/src/helpers/turnState"),
);

const POST = {
  id: "post-1",
  teamId: "circle-1",
  legacyCommentCount: 2,
  legacyEventCount: 2,
  legacyAppEventCount: 0,
  lastAppActivityAt: null,
  counts: {
    id: "post-1",
    commentCount: 7,
    eventCount: 9,
    appEventCount: 0,
    lastAppEventAt: null,
    updatedAt: 0,
  },
  appStreamId: null,
  author: { kind: "member" },
};

it("shares a member's conversation with its reply count", () => {
  expect(postPublicLinkSource(POST)).toEqual({
    kind: "post",
    postId: "post-1",
    teamId: "circle-1",
    replyCount: 7,
    unsupported: false,
  });
});

it.each([
  ["an app stream conversation", { appStreamId: "stream-1" }],
  ["an app's post", { author: { kind: "app" } }],
  ["an agent's post", { author: { kind: "agent" } }],
])("marks %s as unsupported", (_, overrides) => {
  expect(postPublicLinkSource({ ...POST, ...overrides }).unsupported).toBe(true);
});

it("counts replies from the legacy columns until the counts row exists", () => {
  expect(postPublicLinkSource({ ...POST, counts: undefined }).replyCount).toBe(2);
});

it("keeps a post without a loaded author shareable", () => {
  expect(postPublicLinkSource({ ...POST, author: undefined }).unsupported).toBe(false);
});
