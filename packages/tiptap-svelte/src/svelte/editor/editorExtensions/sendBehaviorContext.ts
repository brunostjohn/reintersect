export const SEND_BEHAVIOR_CONTEXT_KEY = Symbol.for("@reintersect/tiptap/send-behavior");

export type SendSurface = "messages" | "comments" | "agentPrompt";

export interface SendBehaviorContext {
  sendsOnEnter: (surface: SendSurface) => boolean;
}
