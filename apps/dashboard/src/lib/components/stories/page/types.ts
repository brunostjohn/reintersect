import type { PublicLinkEntry } from "@reintersect/effect/publicLinks";
import type { WhosThisUser } from "$lib/components/persons/types";

export interface StoryWaitingPersonView {
  readonly personId: string;
  readonly name: string;
  readonly probable: boolean;
  readonly memberId: string | null;
  readonly user: WhosThisUser | null;
}

export interface StoryShareGate {
  readonly known: boolean;
  readonly shareable: boolean;
}

export interface StoryHeaderShare extends StoryShareGate {
  readonly open: (entry: PublicLinkEntry) => void;
}
