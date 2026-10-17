import { Schema } from "effect";
import { router } from "expo-router";
import { haptics } from "@/lib/haptics";

export const CallJoinSource = Schema.Literal(
  "actions_bar",
  "floating_header",
  "calls_block",
  "home",
  "direct",
  "circle_chat",
);

export type CallJoinSource = typeof CallJoinSource.Type;

export interface JoinCallOptions {
  callId: string;
  postId: string;
  teamSlug: string;
  source: CallJoinSource;
}

export const joinCall = ({ callId, postId, teamSlug, source }: JoinCallOptions) => {
  haptics.press();
  router.push({ pathname: "/call/[callId]/live", params: { callId, postId, source, teamSlug } });

  return Promise.resolve();
};
