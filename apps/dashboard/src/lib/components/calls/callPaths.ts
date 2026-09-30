import { resolve } from "$app/paths";

interface CallPathOptions {
  teamSlug: string;
  postId: string;
  callId: string;
}

export const callPath = ({ teamSlug, postId, callId }: CallPathOptions) =>
  resolve(`/circles/${teamSlug}/conversation/${postId}/call/${callId}`);

export const guestCallUrl = (origin: string, shareToken: string) =>
  new URL(`/call/${shareToken}`, origin).toString();
