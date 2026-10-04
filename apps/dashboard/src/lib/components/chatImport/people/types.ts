import type { ChatImportPersonRow } from "$lib/components/chatImport/types";

export interface PeopleToolbarFilter {
  readonly value: string;
  readonly label: string;
  readonly count?: number;
}

export interface PeopleToolbarModel {
  search: string;
  readonly filter: string;
  readonly selectableVisibleCount: number;
  readonly allVisibleSelected: boolean;
  readonly someVisibleSelected: boolean;
  readonly toggleAllVisible: () => void;
  readonly setFilter: (value: string) => void;
}

export type PersonRowPerson = Pick<ChatImportPersonRow, "id" | "displayName" | "avatarUrl">;

export interface PersonRowSelection {
  readonly id: string;
  readonly checked: boolean;
  readonly disabled: boolean;
  readonly label: string;
  readonly onToggle: () => void;
}

export interface MemberMatch {
  readonly memberId: string;
  readonly name: string;
}

export interface MemberSuggestion extends MemberMatch {
  readonly personId: string;
  readonly email: string;
  readonly imageUrl: string | null;
}

export interface PersonRowSuggestion {
  readonly member: MemberSuggestion;
  readonly onAccept: (origin: HTMLElement) => void;
  readonly onReject: (origin: HTMLElement) => void;
}
