import { setPersonCardExtras } from "@reintersect/tiptap-svelte";
import PresenceDot, { PRESENCE_CUTOUT_CLASS } from "$lib/presence/PresenceDot.svelte";
import MemberMentionDetails from "./MemberMentionDetails.svelte";

export const provideMemberCardExtras = () =>
  setPersonCardExtras({
    avatarBadge: PresenceDot,
    avatarFaceClass: PRESENCE_CUTOUT_CLASS,
    details: MemberMentionDetails,
  });
