import type { ContextQuoteSource } from "$lib/components/calls/panel/context/types";
import type { CallEcho } from "$lib/components/calls/types";
import { m } from "@reintersect/copy/messages";
import { Option } from "effect";
import { isCallSource } from "$lib/memory/callSource";
import { referenceAttrsForPermalink } from "./echoReference";

const TRANSCRIPT_SOURCE: ContextQuoteSource = {
  kind: "call",
  label: m.calls_panel_echo_source_transcript(),
};

const CONVERSATION_SOURCE: ContextQuoteSource = {
  kind: "conversation",
  label: m.calls_panel_echo_source_conversation(),
};

export const echoSource = ({ permalink }: Pick<CallEcho, "permalink">) =>
  isCallSource({ permalink, sourceKind: null }) ? TRANSCRIPT_SOURCE : CONVERSATION_SOURCE;

interface QuoteSourceLinkOptions {
  readonly href: string;
  readonly source?: ContextQuoteSource;
}

export const quoteSourceLink = ({ href, source }: QuoteSourceLinkOptions) =>
  Option.match(referenceAttrsForPermalink(href), {
    onNone: () => ({ _tag: "source", source: source ?? echoSource({ permalink: href }) }) as const,
    onSome: (attrs) => ({ _tag: "reference", attrs }) as const,
  });
