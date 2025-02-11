import { z } from "zod";

export const step2Schema = z.object({
  orgName: z.string().min(2),
});

export type Step2Schema = typeof step2Schema;
