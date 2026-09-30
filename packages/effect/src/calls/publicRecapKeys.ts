import { Duration } from "effect";

export const PUBLIC_RECAP_CACHE_TTL = Duration.hours(2);

export const PUBLIC_RECAP_PATHS_TTL = Duration.days(62);

export const publicRecapChromeKey = (callId: string) => `recap:chrome:${callId}`;

export const publicRecapTokenKey = (tokenHash: string) => `recap:token:${tokenHash}`;

export const publicRecapPathsKey = (callId: string) => `recap:paths:${callId}`;

export const publicRecapEventsChannel = (callId: string) => `recap:events:${callId}`;

export const publicRsvpInviteKey = (tokenHash: string) => `rsvp:invite:${tokenHash}`;

export const publicRsvpPathsKey = (callId: string) => `rsvp:paths:${callId}`;
