import { z } from "zod";

export const youFormSchema = z.object({
  firstName: z.string().min(1, "We need your first name to continue."),
  lastName: z.string().min(1, "We need your last name to continue."),
  profile: z.instanceof(File).optional(),
});

export type YouFormSchema = typeof youFormSchema;
