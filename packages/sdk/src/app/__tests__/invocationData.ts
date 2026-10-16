export const AUTHOR = { id: "member_1", kind: "member", memberId: "member_1", displayName: "Ada" };

export const INVOCATION = {
  surface: { kind: "circle", circleId: "circle_1", conversationId: null },
  invocationId: "inv_1",
  interactionToken: "reiinv_1",
};

export const contextMessage = (text: string, id = "msg_1") => ({
  id,
  text,
  author: AUTHOR,
  createdAt: "2026-10-13T10:00:00.000Z",
});

export const messageActionRunData = (id: string, text: string) => ({
  id,
  message: { id: "msg_1", conversationId: "conv_1", text, author: AUTHOR },
  context: { level: "message", message: contextMessage(text) },
  ...INVOCATION,
});
