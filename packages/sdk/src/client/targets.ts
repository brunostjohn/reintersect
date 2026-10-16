import type { BlockTarget } from "./inputTypes";

export const withTarget = <P extends object>(target: BlockTarget, payload: P) => {
  if ("conversationId" in target) {
    return { payload: { ...payload, conversationId: target.conversationId } };
  }
  if ("replyTo" in target) return { payload: { ...payload, replyTo: target.replyTo } };
  return { payload: { ...payload, circleId: target.circleId } };
};
