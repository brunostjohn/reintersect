import type { QueryResultType } from "@reintersect/database/zero";
import { m } from "@reintersect/copy/messages";
import { userDisplayName } from "@reintersect/effect/clientUtils";
import { queries } from "@reintersect/zero";
import { Debounced } from "runed";
import { useZeroQuery } from "$lib/components/zero";

const MAX_SUGGESTIONS = 5;
const SEARCH_DEBOUNCE_MS = 50;

type OrgMember = QueryResultType<typeof queries.orgs.orgMembers>[number];
type PendingInvitation = QueryResultType<typeof queries.orgs.pendingInvitations>[number];

export interface InviteMemberSuggestionMember {
  kind: "member";
  id: string;
  member: OrgMember;
  title: string;
  subtitle: string;
  isCurrentUser: boolean;
}

export interface InviteMemberSuggestionPendingInvitation {
  kind: "pendingInvitation";
  id: string;
  invitation: PendingInvitation;
  title: string;
  subtitle: string;
}

export type InviteMemberSuggestion =
  | InviteMemberSuggestionMember
  | InviteMemberSuggestionPendingInvitation;

export const normalizeInviteEmail = (email: string) => email.trim().toLowerCase();

const memberName = (member: OrgMember) =>
  userDisplayName(
    member.user,
    member.user?.email || m.settings_workspace_invite_suggestion_workspace_member(),
  );

class InviteMemberSuggestionsStore {
  #debouncedInviteSearch;
  #membersQuery;
  #pendingInvitationsQuery;
  #meMemberQuery;

  #memberEmails = $derived.by(
    () =>
      new Set(
        (this.#membersQuery.current ?? [])
          .map((member) => member.user?.email)
          .filter((email): email is string => typeof email === "string" && email.length > 0)
          .map(normalizeInviteEmail),
      ),
  );

  #memberIdByEmail = $derived.by(
    () =>
      new Map<string, string>(
        (this.#membersQuery.current ?? [])
          .map((member) => [normalizeInviteEmail(member.user?.email ?? ""), member.id] as const)
          .filter(([email]) => email.length > 0),
      ),
  );

  #pendingInviteEmails = $derived.by(
    () =>
      new Set(
        (this.#pendingInvitationsQuery.current ?? [])
          .map((invitation) => invitation.email)
          .filter((email) => !!email)
          .map(normalizeInviteEmail),
      ),
  );

  #suggestions = $derived.by(() => {
    const inputEmail = this.#debouncedInviteSearch.current;
    if (!inputEmail) return [];

    const memberSuggestions: InviteMemberSuggestion[] = (this.#membersQuery.current ?? [])
      .filter((member) => normalizeInviteEmail(member.user?.email ?? "").includes(inputEmail))
      .map((member) => ({
        kind: "member" as const,
        id: member.id,
        member,
        title: memberName(member),
        subtitle: member.user?.email ?? "",
        isCurrentUser: member.user?.id === this.#meMemberQuery.current?.userId,
      }));

    const pendingInvitationSuggestions: InviteMemberSuggestion[] = (
      this.#pendingInvitationsQuery.current ?? []
    )
      .filter((invitation) => normalizeInviteEmail(invitation.email).includes(inputEmail))
      .map((invitation) => ({
        kind: "pendingInvitation" as const,
        id: invitation.id,
        invitation,
        title: m.settings_workspace_invite_suggestion_pending_invite(),
        subtitle: invitation.email,
      }));

    return [...memberSuggestions, ...pendingInvitationSuggestions].slice(0, MAX_SUGGESTIONS);
  });

  constructor(search: () => string | undefined) {
    this.#debouncedInviteSearch = new Debounced(
      () => normalizeInviteEmail(search() ?? "") || undefined,
      SEARCH_DEBOUNCE_MS,
    );

    this.#membersQuery = useZeroQuery(() =>
      queries.orgs.orgMembers({
        limit: MAX_SUGGESTIONS,
        ...(this.#debouncedInviteSearch.current
          ? { search: this.#debouncedInviteSearch.current }
          : {}),
      }),
    );
    this.#pendingInvitationsQuery = useZeroQuery(() =>
      queries.orgs.pendingInvitations({
        limit: MAX_SUGGESTIONS,
        ...(this.#debouncedInviteSearch.current
          ? { search: this.#debouncedInviteSearch.current }
          : {}),
      }),
    );
    this.#meMemberQuery = useZeroQuery(() => queries.people.meMember());
  }

  get currentUserEmail() {
    return normalizeInviteEmail(this.#meMemberQuery.current?.user?.email ?? "");
  }

  get memberEmails() {
    return this.#memberEmails;
  }

  get memberIdByEmail(): ReadonlyMap<string, string> {
    return this.#memberIdByEmail;
  }

  get pendingInviteEmails() {
    return this.#pendingInviteEmails;
  }

  get suggestions() {
    return this.#suggestions;
  }
}

export const useInviteMemberSuggestions = (search: () => string | undefined) =>
  new InviteMemberSuggestionsStore(search);
