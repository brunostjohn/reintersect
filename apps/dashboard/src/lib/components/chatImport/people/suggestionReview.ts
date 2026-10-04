import type { Attachment } from "svelte/attachments";
import type { MemberMatchDraft } from "./memberMatchDraft.svelte";
import { Option } from "effect";
import { flushSync } from "svelte";
import {
  ACCEPT_ALL_FOCUS_TARGETS,
  REVIEW_FOCUS_TARGETS,
  ROW_FOCUS_TARGETS,
  settleFocus,
} from "./rowFocus";

export interface SuggestionDraft {
  search: string;
  readonly matches: MemberMatchDraft;
  readonly setFilter: (value: string) => void;
}

const settleRow = (origin: HTMLElement, change: () => void) =>
  settleFocus({ within: origin.closest("li"), targets: ROW_FOCUS_TARGETS, change });

export class SuggestionReview {
  readonly #draft: () => SuggestionDraft;
  #box: HTMLElement | null = null;

  constructor(draft: () => SuggestionDraft) {
    this.#draft = draft;
  }

  box: Attachment<HTMLElement> = (node) => {
    this.#box = node;

    return () => {
      if (this.#box === node) this.#box = null;
    };
  };

  review = () =>
    settleFocus({
      within: this.#box,
      targets: REVIEW_FOCUS_TARGETS,
      change: () => {
        const draft = this.#draft();

        draft.search = "";
        draft.setFilter("suggested");
      },
    });

  acceptAll = () =>
    settleFocus({
      within: this.#box,
      targets: ACCEPT_ALL_FOCUS_TARGETS,
      change: this.#draft().matches.acceptAll,
    });

  rowSuggestion = (personId: string) => {
    const { matches } = this.#draft();

    return Option.getOrUndefined(
      Option.map(matches.pendingFor(personId), (member) => ({
        member,
        onAccept: (origin: HTMLElement) => settleRow(origin, () => matches.accept(personId)),
        onReject: (origin: HTMLElement) => settleRow(origin, () => matches.reject(personId)),
      })),
    );
  };

  rejectNow = (personId: string) => flushSync(() => this.#draft().matches.reject(personId));
}
