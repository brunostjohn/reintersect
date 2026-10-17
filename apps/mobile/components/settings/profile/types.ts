export type ProfileNameField = "firstName" | "lastName" | "subtitle";

export type ProfileCardField = "bio" | "links" | "phone" | "email" | "shareEmail";

export interface ContactChange {
  readonly phone?: string | null;
  readonly email?: string | null;
  readonly shareEmail?: boolean;
}
