import { Schema } from "effect";
import { LUCIDE_ICON_NAMES } from "./lucideIcons.generated.ts";

export { LUCIDE_ICON_NAMES, type LucideIconName } from "./lucideIcons.generated.ts";

export const APP_ICON = "app";

export const IconNameSchema = Schema.Literal(...LUCIDE_ICON_NAMES, APP_ICON);

export type IconName = typeof IconNameSchema.Type;
