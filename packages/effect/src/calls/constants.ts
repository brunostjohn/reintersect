const MINUTE_MS = 60_000;

export const CALL_MAX_DURATION_MS = 4 * 60 * MINUTE_MS;
export const CALL_CAP_WARNING_MS = 10 * MINUTE_MS;
export const CALL_JOIN_WINDOW_MS = 15 * MINUTE_MS;
export const CALL_WIND_DOWN_MS = 5 * MINUTE_MS;
export const CALL_TOKEN_TTL_MS = 15 * MINUTE_MS;
export const CALL_NEVER_JOINED_MS = 10 * MINUTE_MS;
export const CALL_GUEST_CREDENTIAL_TTL_MS = 24 * 60 * MINUTE_MS;
export const CALL_MAX_GUESTS = 20;
export const CALL_ROOM_MAX_PARTICIPANTS = 25;
export const CALL_GUEST_NAME_MAX_LENGTH = 60;
export const DEFAULT_CALL_DURATION_MINUTES = 30;
export const CALL_CHAT_BODY_MAX_LENGTH = 8000;
export const CALL_CHAT_TEXT_MAX_LENGTH = 2000;
export const CALL_CHAT_BODY_CUSTOM_EMOJI_LIMIT = 32;
export const CALL_CHAT_PAGE_SIZE = 200;
export const CALL_CHAT_TOPIC = "call.chat";
export const CALL_CHAT_REACTION_TOPIC = "call.chat.reaction";
export const CALL_LISTENER_NAME = "Reintersect";

export const callRoomName = (callId: string) => `call_${callId}`;

export const CALL_PRESENT_PEOPLE_LIMIT = 12;
