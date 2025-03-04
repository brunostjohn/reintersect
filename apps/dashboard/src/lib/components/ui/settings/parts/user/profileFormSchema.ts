import { z } from "zod";

export const profileFormSchema = z.object({
  firstName: z.string().min(1).optional(),
  lastName: z.string().min(1).optional(),
  email: z.string().email().optional(),
  image: z.instanceof(File).optional(),
  subtitle: z.string().optional(),
});

export type ProfileFormSchema = typeof profileFormSchema;
