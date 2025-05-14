import { z } from "zod";

export const youFormSchema = z.object({
  firstName: z.string().min(1),
  lastName: z.string().min(1),
  profile: z.instanceof(File).optional(),
});

export type YouFormSchema = typeof youFormSchema;
