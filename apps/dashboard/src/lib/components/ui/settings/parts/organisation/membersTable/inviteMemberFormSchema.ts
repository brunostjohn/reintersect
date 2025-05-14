import { z } from "zod";

export const inviteMemberFormSchema = z.object({
  email: z.string().email(),
  role: z.enum(["admin", "member"]).default("member"),
});

export type InviteMemberFormSchema = typeof inviteMemberFormSchema;
