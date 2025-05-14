import { z } from "zod";

export const workspaceFormSchema = z.object({
  name: z.string().min(1),
  logo: z.instanceof(File).optional(),
});

export type WorkspaceFormSchema = typeof workspaceFormSchema;
