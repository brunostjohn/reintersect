import { z } from "zod";

export const teamsFormSchema = z.object({
  name: z.string().min(1),
  slug: z
    .string()
    .min(1)
    .regex(/^[a-z0-9-]+$/),
  emoji: z.string().emoji(),
});

export type TeamsFormSchema = z.infer<typeof teamsFormSchema>;
