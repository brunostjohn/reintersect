/// <reference types="jest" />
// biome-ignore-all lint/correctness/noUndeclaredVariables: Jest provides its globals in this test environment.

import { Option } from "effect";
import { parseVideoMomentReply, videoMomentReplyHref, withVideoMoment } from "./videoMomentReply";

const moment = { assetId: "video-1", timeMs: 83_000, label: "Roadmap review" };

it("round-trips a thread reply moment through conversation route params", () => {
  const href = videoMomentReplyHref({
    target: {
      postId: "post-1",
      threadRootId: "reply-1",
      replyId: "reply-2",
      parentReplyId: "reply-1",
    },
    moment,
  });

  expect(href).toEqual({
    pathname: "/conversation/[id]",
    params: {
      id: "post-1",
      momentAssetId: "video-1",
      momentTimeMs: "83000",
      momentLabel: "Roadmap review",
      momentThreadId: "reply-1",
      replyId: "reply-2",
      parentReplyId: "reply-1",
    },
  });
  expect(parseVideoMomentReply(href.params)).toEqual(Option.some(moment));
  expect(parseVideoMomentReply({ momentAssetId: "video-1", momentTimeMs: "soon" })).toEqual(
    Option.none(),
  );
});

it("prefixes the reply with the moment chip the way the web composer inserts it", () => {
  const typed = {
    type: "doc",
    content: [{ type: "paragraph", content: [{ type: "text", text: "Agreed" }] }],
  };

  expect(withVideoMoment(typed, moment)).toEqual({
    type: "doc",
    content: [
      {
        type: "paragraph",
        content: [
          { type: "videoMoment", attrs: moment },
          { type: "text", text: " " },
          { type: "text", text: "Agreed" },
        ],
      },
    ],
  });
  expect(withVideoMoment({ type: "doc", content: [{ type: "bulletList" }] }, moment)).toEqual({
    type: "doc",
    content: [
      {
        type: "paragraph",
        content: [
          { type: "videoMoment", attrs: moment },
          { type: "text", text: " " },
        ],
      },
      { type: "bulletList" },
    ],
  });
});
