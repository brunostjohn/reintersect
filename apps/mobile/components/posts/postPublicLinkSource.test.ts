/// <reference types="jest" />

import { postPublicLinkSource } from "./postPublicLinkSource";

const POST = {
  id: "post-1",
  teamId: "circle-1",
  commentCount: 7,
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

it("keeps a post without a loaded author shareable", () => {
  expect(postPublicLinkSource({ ...POST, author: undefined }).unsupported).toBe(false);
});
