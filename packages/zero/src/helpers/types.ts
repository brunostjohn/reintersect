export type WithUserId = { readonly userId: string };
export type WithMemberId = { readonly memberId: string };
export type WithOrgId = { readonly orgId: string };
export type SessionCtx = WithUserId & WithMemberId & WithOrgId;
export type TeamAccess = "member" | "admin" | "owner";
