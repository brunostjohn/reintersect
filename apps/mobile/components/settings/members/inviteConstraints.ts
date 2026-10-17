import { Array, Option } from "effect";
import { normalizeInviteEmail } from "@/components/settings/inviteEmailChips";

interface InviteMemberSource {
  readonly id: string;
  readonly user?: { readonly email?: string | null } | null;
}

interface InviteConstraintsOptions {
  readonly currentUserEmail: string | undefined;
  readonly members: ReadonlyArray<InviteMemberSource>;
  readonly pendingEmails: ReadonlyArray<string>;
  readonly circleVisibility: string | undefined;
}

const normalizedEmail = (email: string | null | undefined) =>
  Option.fromNullable(email).pipe(
    Option.map(normalizeInviteEmail),
    Option.filter((value) => value.length > 0),
  );

export const inviteConstraintsOf = ({
  currentUserEmail,
  members,
  pendingEmails,
  circleVisibility,
}: InviteConstraintsOptions) => {
  const memberEntries = Array.filterMap(members, (member) =>
    normalizedEmail(member.user?.email).pipe(Option.map((email) => [email, member.id] as const)),
  );
  const addsToCircle = circleVisibility !== undefined && circleVisibility !== "public";

  return {
    currentUserEmail: normalizeInviteEmail(currentUserEmail ?? ""),
    memberEmails: new Set(Array.map(memberEntries, ([email]) => email)),
    pendingInviteEmails: new Set(Array.filterMap(pendingEmails, normalizedEmail)),
    circleMemberIds: addsToCircle ? new Map(memberEntries) : undefined,
  };
};
