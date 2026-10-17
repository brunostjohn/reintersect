import type { Href } from "expo-router";
import type { DmCallEntry } from "./types";
import { Option, Schema } from "effect";

const ExplicitSource = Schema.Literal("dm_header", "dm_ring", "dm_chat");

const SkipParam = Schema.Literal("0", "1");

const decodeSource = Schema.decodeUnknownOption(ExplicitSource);

const decodeSkip = Schema.decodeUnknownOption(SkipParam);

export interface DmCallLocation {
  readonly partnerMemberId: string;
  readonly callId: string;
}

export const dmCallHref = (
  { partnerMemberId, callId }: DmCallLocation,
  entry?: DmCallEntry,
): Href => ({
  pathname: "/person/[id]/call/[callId]",
  params: {
    id: partnerMemberId,
    callId,
    ...(entry && { skip: entry.skipPreview ? "1" : "0", source: entry.source }),
  },
});

export const dmRecapHref = ({ partnerMemberId, callId }: DmCallLocation): Href => ({
  pathname: "/person/[id]/call/[callId]/summary",
  params: { id: partnerMemberId, callId },
});

export const dmChatHref = (partnerMemberId: string): Href => ({
  pathname: "/person/[id]",
  params: { id: partnerMemberId },
});

export interface DmCallEntryParams {
  readonly skip?: string;
  readonly source?: string;
}

export const resolveDmCallEntry = (
  { skip, source }: DmCallEntryParams,
  ringingForViewer: boolean,
) =>
  Option.match(Option.all({ skip: decodeSkip(skip), source: decodeSource(source) }), {
    onNone: (): DmCallEntry => ({ skipPreview: ringingForViewer, source: "direct" }),
    onSome: (explicit): DmCallEntry => ({
      skipPreview: explicit.skip === "1",
      source: explicit.source,
    }),
  });
