import { z } from "zod";

export const organisationFormSchema = z.object({
  name: z.string().min(1, { message: "Name is required" }),
  logo: z.instanceof(File).optional(),
});

export type OrganisationFormSchema = typeof organisationFormSchema;
