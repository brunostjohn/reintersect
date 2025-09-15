import { z } from "zod";

export const workspaceFormSchema = z.object({
  name: z.string().min(1),
});

export type WorkspaceFormSchema = typeof workspaceFormSchema;
