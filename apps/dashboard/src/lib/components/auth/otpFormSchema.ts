import { z } from "zod";

export const otpFormSchema = z.object({
  otp: z
    .string()
    .length(6, "Your code must be 6 digits long")
    .regex(/^\d+$/, "Your code must only contain numbers"),
});

export type OTPFormSchema = typeof otpFormSchema;
