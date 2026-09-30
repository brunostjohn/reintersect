import type {
  RecapClipCall,
  RecapCopyOptions,
  RecapQuoteSpeaker,
} from "@reintersect/recap-svelte/clipboard";
import type { CallChatMessage } from "$lib/components/calls/types";
import { getCallRecapPermalink } from "@reintersect/effect/schema";
import { projectAnchorText } from "@reintersect/tiptap/isomorphic";
import { Array, Option } from "effect";
import { DASHBOARD_URL } from "$lib/constants";

export interface CallChatIdentity {
  readonly callId: string;
  readonly postId: string;
  readonly teamSlug: string;
  readonly title: string;
}

export const callChatClipCall = ({
  callId,
  postId,
  teamSlug,
  title,
}: CallChatIdentity): RecapClipCall => ({
  source: {
    _tag: "app",
    url: getCallRecapPermalink({ origin: DASHBOARD_URL, callId, postId, teamSlug }),
  },
  title: title.trim(),
  timelineOriginMs: null,
});

interface CallChatCopyOptions {
  readonly identity: CallChatIdentity | undefined;
  readonly messages: readonly CallChatMessage[];
}

const settledMessage = (messages: readonly CallChatMessage[], id: string) =>
  Array.findFirst(
    messages,
    (message) => message.id === id && message.pending !== true && message.failed !== true,
  );

export const callChatCopyOptions = ({
  identity,
  messages,
}: CallChatCopyOptions): RecapCopyOptions => ({
  call: identity === undefined ? null : callChatClipCall(identity),
  segments: [],
  speakers: new Map<string, RecapQuoteSpeaker>(),
  message: (id) =>
    Option.getOrUndefined(
      Option.map(
        settledMessage(messages, id),
        ({ participantId, name, body, createdAt, reactions }) => ({
          id,
          participantId,
          name,
          body,
          text: projectAnchorText(body),
          createdAt,
          reactions,
        }),
      ),
    ),
});
