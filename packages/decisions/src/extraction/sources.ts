import type { MessageSourceReference, ResourceSourceReference, SourceReference } from "./types";

export const isMessageSource = <A extends SourceReference>(
  source: A,
): source is A & MessageSourceReference => "messageId" in source;

export const isResourceSource = <A extends SourceReference>(
  source: A,
): source is A & ResourceSourceReference => "referenceId" in source;
