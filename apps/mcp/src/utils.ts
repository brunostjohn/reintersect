import { z } from "zod";

export const returnWidget = z
  .boolean()
  .optional()
  .default(false)
  .describe(
    "Whether to return a widget or not. If not provided, the widget will NOT be returned. Use this ONLY if you think the user will want to see a graphical representation of what you're returning (so not when it's an intermediate step in a conversation).",
  );
