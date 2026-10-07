import { deriveConnectKey } from "@reintersect/effect/utils";

const pad = (index: number) => String(index).padStart(2, "0");

export const CONNECT_CONNECTION_ID = "e2e-share-connect";

export const CONNECT_TEAM_ID = "e2e-share-connect-circle";

export const CONNECT_HOST_PEER_ID = "e2e-share-connect-host";

export const CONNECT_CIRCLE_NAME = "Lumen launch partners";

export const CONNECT_CIRCLE_SLUG = "e2e-share-connect-lumen";

export const CONNECT_LINK_NONCE = "e2eShareConnectLinkNonceKeepsTheKeyStable0000";

const CONNECT_ROTATED_NONCE = "e2eShareConnectRotatedNonceNamesAnOldKey000000";

export const CONNECT_KEY = deriveConnectKey({
  nonce: CONNECT_LINK_NONCE,
  connectionId: CONNECT_CONNECTION_ID,
});

export const CONNECT_ROTATED_KEY = deriveConnectKey({
  nonce: CONNECT_ROTATED_NONCE,
  connectionId: CONNECT_CONNECTION_ID,
});

export const CONNECT_HOST_WORKSPACE_NAME = "Reintersect";

export const connectSlackPeerId = (connectionId: string) => `${connectionId}-slack`;

export const CONNECT_VIEWER_NAME = "Priya Natarajan";

export const CONNECT_VIEWER_EXTERNAL_ID = "UE2ESHAREVIEWER";

export const CONNECT_VIEWER_TOKEN = "e2eShareConnectViewerTokenKeepsTheSessionStable000";

export const CONNECT_CONVERSATION_COUNT = 40;

export const CONNECT_REPLY_COUNT = 60;

export const connectConversationId = (index: number) => `e2e-share-connect-post-${pad(index)}`;

export const connectConversationTitle = (index: number) => `Lumen rollout checkpoint ${pad(index)}`;

export const CONNECT_THREAD_ID = "e2e-share-connect-thread";

export const CONNECT_THREAD_TITLE = "Lumen pilot: what ships in the first week";

export const CONNECT_THREAD_BODY =
  "Here is everything we agreed for the pilot, one reply per item.";

export const connectReplyId = (index: number) => `e2e-share-connect-reply-${pad(index)}`;

export const connectReplyText = (index: number) => `Pilot item ${pad(index)} is ready for review.`;

export const CONNECT_INTERNAL_REPLY_ID = "e2e-share-connect-internal";

export const CONNECT_INTERNAL_REPLY_TEXT = "Internal only: Lumen's pricing floor is negotiable.";

export const CONNECT_PERMALINK_REPLY = CONNECT_REPLY_COUNT - 2;

export const CONNECT_ENDED_CONNECTION_ID = "e2e-share-connect-ended";

export const CONNECT_ENDED_TEAM_ID = "e2e-share-connect-ended-circle";

export const CONNECT_ENDED_HOST_PEER_ID = "e2e-share-connect-ended-host";

export const CONNECT_ENDED_CIRCLE_NAME = "Lumen beta archive";

export const CONNECT_ENDED_CIRCLE_SLUG = "e2e-share-connect-lumen-archive";

export const CONNECT_ENDED_KEY = deriveConnectKey({
  nonce: CONNECT_LINK_NONCE,
  connectionId: CONNECT_ENDED_CONNECTION_ID,
});

export const CONNECT_ENDED_VIEWER_TOKEN = "e2eShareConnectEndedViewerTokenKeepsTheArchiveOpen";

export const CONNECT_ENDED_POST_ID = "e2e-share-connect-ended-post";

export const CONNECT_ENDED_POST_TITLE = "Lumen beta wrap-up";
