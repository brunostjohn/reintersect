/// <reference types="jest" />

import { citedMessageRoute } from "./citedMessageRoute";

const message = {
  id: "message-1",
  postId: null,
  repliesToId: null,
  team: { slug: "frens" },
  post: null,
};

describe("cited message routing", () => {
  it("opens an unfiled chat message in the circle chat", () => {
    expect(citedMessageRoute(message)).toEqual({
      pathname: "/circle/[slug]",
      params: { slug: "frens", message: "message-1" },
    });
  });

  it("opens a filed message in its conversation at the reply", () => {
    expect(citedMessageRoute({ ...message, postId: "post-1" })).toEqual({
      pathname: "/conversation/[id]",
      params: { id: "post-1", replyId: "message-1" },
    });
  });

  it("opens a subreply under its parent", () => {
    expect(
      citedMessageRoute({
        ...message,
        postId: "post-1",
        repliesToId: "parent-1",
        team: null,
        post: { team: { slug: "frens" } },
      }),
    ).toEqual({
      pathname: "/conversation/[id]",
      params: { id: "post-1", parentReplyId: "parent-1", replyId: "message-1" },
    });
  });

  it("gives up when the message has no circle", () => {
    expect(citedMessageRoute({ ...message, team: null })).toBeNull();
  });
});
