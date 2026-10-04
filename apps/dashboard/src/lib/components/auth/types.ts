export type ConnectInviteDestination = "sign_in" | "profile" | "workspace" | "pick_org" | "join";

export interface GoogleSignInContext {
  readonly inviteId?: string;
  readonly continueTo?: string;
  readonly connectInvite?: string;
}
