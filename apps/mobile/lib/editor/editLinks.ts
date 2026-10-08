import { DASHBOARD_URL } from "@/lib/constants";

export const buildDashboardUrl = (webPath: string): string => `${DASHBOARD_URL}${webPath}`;
