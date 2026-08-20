import type { WorkingLine } from "$lib/components/agents/workingLines";
import { DEFAULT_WORKING_LINE } from "$lib/components/agents/workingLines";
import { CORPORATE_LINES } from "$lib/components/agents/workingLinesCorporate";
import { DEV_LINES } from "$lib/components/agents/workingLinesDev";
import { GENZ_LINES } from "$lib/components/agents/workingLinesGenz";
import { SELF_OWN_LINES } from "$lib/components/agents/workingLinesSelfOwn";
import { SPICY_LINES } from "$lib/components/agents/workingLinesSpicy";
import { TECH_BRO_LINES } from "$lib/components/agents/workingLinesTechBro";

export const WORKING_LINES: WorkingLine[] = [
  DEFAULT_WORKING_LINE,
  ...GENZ_LINES,
  ...SELF_OWN_LINES,
  ...CORPORATE_LINES,
  ...DEV_LINES,
  ...SPICY_LINES,
  ...TECH_BRO_LINES,
];
