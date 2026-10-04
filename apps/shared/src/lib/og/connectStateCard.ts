import type { ConnectOgState } from "./connectTypes";
import type { ErrorCard } from "./types";
import { m } from "@reintersect/copy/messages";
import { Match } from "effect";

const connectStateCopy = Match.type<ConnectOgState>().pipe(
  Match.when("linkInvalid", () => ({
    title: m.connect_og_link_invalid_title(),
    detail: m.connect_viewer_invalid_hint(),
  })),
  Match.when("conversationMissing", () => ({
    title: m.connect_og_conversation_missing_title(),
    detail: m.connect_og_conversation_missing_detail(),
  })),
  Match.when("callMissing", () => ({
    title: m.connect_og_call_missing_title(),
    detail: m.connect_og_call_missing_detail(),
  })),
  Match.when("inviteExpired", () => ({
    title: m.connect_join_invalid_expired_title(),
    detail: m.connect_og_invite_expired_detail(),
  })),
  Match.when("inviteConsumed", () => ({
    title: m.connect_join_invalid_consumed_title(),
    detail: m.connect_og_invite_consumed_detail(),
  })),
  Match.when("inviteRevoked", () => ({
    title: m.connect_join_invalid_revoked_title(),
    detail: m.connect_og_invite_revoked_detail(),
  })),
  Match.when("inviteUnknown", () => ({
    title: m.connect_join_invalid_unknown_title(),
    detail: m.connect_og_invite_unknown_detail(),
  })),
  Match.exhaustive,
);

export const connectStateCard = (state: ConnectOgState) =>
  ({ id: "unavailable", writtenDots: 0, ...connectStateCopy(state) }) satisfies ErrorCard;
