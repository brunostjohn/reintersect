import type { PersonId } from "$lib/story/types";

export type CopyLinkTarget =
  | "talk"
  | "signup"
  | "email"
  | "developers"
  | "about-backers"
  | "integrations-built-in"
  | "compare"
  | "compare-side-by-side"
  | "compare-moving";

export interface CopyLink {
  text: string;
  target: CopyLinkTarget;
}

export type CopySegment = string | CopyLink;

export type CopyText = string | readonly CopySegment[];

export interface CopySource {
  id: string;
  label: string;
  quote?: string;
  href: string;
}

export interface CompareMessage {
  id: string;
  person: PersonId;
  name: string;
  time: string;
  text: string;
}

export interface CompareFact {
  id: string;
  title: string;
  body: string;
  sources: readonly string[];
}

export interface CompareCell {
  text: CopyText;
  sources?: readonly string[];
}

export interface CompareRow {
  id: string;
  label: string;
  cells: readonly CompareCell[];
}
