import { resolve } from "$app/paths";

interface CallPathOptions {
  teamSlug: string;
  postId: string;
  callId: string;
}

export const callPath = ({ teamSlug, postId, callId }: CallPathOptions) =>
  resolve(`/circles/${teamSlug}/conversation/${postId}/call/${callId}`);

interface DmCallPathOptions {
  partnerMemberId: string;
  callId: string;
}

export const dmCallHref = ({ partnerMemberId, callId }: DmCallPathOptions) =>
  resolve(`/people/${partnerMemberId}/call/${callId}`);

export const dmCallRecapHref = ({ partnerMemberId, callId }: DmCallPathOptions) =>
  resolve(`/people/${partnerMemberId}/call/${callId}/summary`);

export const guestCallUrl = (origin: string, shareToken: string) =>
  new URL(`/call/${shareToken}`, origin).toString();
