const RECAP_TOKEN_LENGTH = 43;

const shareToken = (label: string) => label.padEnd(RECAP_TOKEN_LENGTH, "0");

export const MEMBER_EMAIL = "brunost.john@icloud.com";

export const MEMBER_STORAGE_STATE = "e2e/.auth/member.json";

export const RECAP_CIRCLE_NAME = "All Hands";

export const READY_RECAP_TOKEN = shareToken("e2eShareReadyRecap");

export const WRITING_RECAP_TOKEN = shareToken("e2eShareWritingRecap");

export const EXPIRED_RECAP_TOKEN = shareToken("e2eShareExpiredGuestRecap");

export const UNKNOWN_RECAP_TOKEN = shareToken("e2eShareUnknownRecap");

export const RSVP_ONE_CLICK_TOKEN = shareToken("e2eShareRsvpOneClick");

export const RSVP_CALENDAR_TOKEN = shareToken("e2eShareRsvpCalendar");

export const READY_CALL_ID = "e2e-share-ready-call";

export const WRITING_CALL_ID = "e2e-share-writing-call";

export const RSVP_CALL_ID = "e2e-share-rsvp-call";

export const READY_CALL_TITLE = "Importer rollout review";

export const WRITING_CALL_TITLE = "Pricing follow-up";

export const RSVP_CALL_TITLE = "Launch review with Lumen";

export const READY_SUMMARY_HEADLINE = "The importer ships to the ten largest workspaces next week.";

export const SEGMENT_COUNT = 16;

export const CHAT_COUNT = 6;

const TRANSCRIPT_PHRASES = [
  "we start with the ten largest workspaces",
  "support gets the rollout note the day before",
  "the importer keeps the original timestamps",
  "anything over a gigabyte goes through the queue",
  "we check the error rate after every batch",
  "the guides need one more screenshot pass",
  "the long tail can wait until the second week",
  "we pause the rollout if imports fail twice",
];

const CHAT_PHRASES = [
  "the rollout sheet is pinned in the circle",
  "adding the support macro now",
  "can we keep the old importer for a week",
  "the batch dashboard link is in the doc",
  "thumbs up from the support side",
];

export const transcriptLine = (seq: number) =>
  `Line ${seq}: ${TRANSCRIPT_PHRASES[seq % TRANSCRIPT_PHRASES.length]}.`;

export const chatMessage = (index: number) =>
  `Message ${index}: ${CHAT_PHRASES[index % CHAT_PHRASES.length]}`;

export const SEEDED_TRANSCRIPT_AND_CHAT = [
  ...Array.from({ length: SEGMENT_COUNT }, (_, seq) => transcriptLine(seq)),
  ...Array.from({ length: CHAT_COUNT }, (_, index) => chatMessage(index)),
];

export const chatMessageId = (index: number) => `e2e-share-chat-${String(index).padStart(3, "0")}`;

export const recapPath = (token: string) => `/call/${token}`;

export const rsvpPath = (token: string) => `/rsvp/${token}`;
