import { z } from "zod";

export const step1Schema = z.object({
  firstName: z.string().min(2),
  lastName: z.string().min(2),
});

export type Step1Schema = typeof step1Schema;
