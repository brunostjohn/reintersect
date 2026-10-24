import type { ConnectedToolRef } from "#services/connectedTools/types";
import { Array } from "effect";
import {
  FETCH_URL_SLUG,
  IMAGE_SEARCH_SLUG,
  NEWS_SEARCH_SLUG,
  WEB_SEARCH_SLUG,
} from "#services/connectedTools/searchIntent";

export const KNOWN_READ_ONLY_TOOL_SLUGS: ReadonlyArray<string> = [
  WEB_SEARCH_SLUG,
  FETCH_URL_SLUG,
  NEWS_SEARCH_SLUG,
  IMAGE_SEARCH_SLUG,
];

export const isReadOnlyTool = ({ slug, readOnly }: Pick<ConnectedToolRef, "slug" | "readOnly">) =>
  readOnly || Array.contains(KNOWN_READ_ONLY_TOOL_SLUGS, slug);

export const isWriteItem = (ref: ConnectedToolRef) => !isReadOnlyTool(ref);
