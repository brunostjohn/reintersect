import { z } from "zod";

export const loginFormSchema = z.object({
  email: z.string().email("Please enter a valid email address"),
});

export type LoginFormSchema = typeof loginFormSchema;
