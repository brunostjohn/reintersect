import type { IntegrationGroupId } from "$lib/copy/integrations";
import { isIntegrationGroupId } from "$lib/integrations/search";

const CATEGORY_GROUPS = {
  communication: [
    "email",
    "communication",
    "team-chat",
    "team-collaboration",
    "phone-&-sms",
    "video-conferencing",
    "notifications",
    "transactional-email",
    "call-tracking",
    "webinars",
  ],
  developer: [
    "developer-tools",
    "databases",
    "server-monitoring",
    "it-operations",
    "security-&-identity-tools",
    "model-context-protocol",
    "app-builder",
    "website-builders",
    "website-&-app-building",
    "internet-of-things",
    "url-shortener",
  ],
  ai: [
    "artificial-intelligence",
    "ai-agents",
    "ai-content-generation",
    "ai-models",
    "ai-web-scraping",
    "ai-document-extraction",
    "ai-chatbots",
    "ai-sales-tools",
    "ai-meeting-assistants",
    "ai-assistants",
    "ai-safety-compliance-detection",
    "media-generation",
    "video-generation",
    "transcription",
    "audio-&-speech",
  ],
  productivity: [
    "productivity",
    "documents",
    "notes",
    "spreadsheets",
    "calendar",
    "scheduling-&-booking",
    "file-management-&-storage",
    "content-&-files",
    "documents-&-ocr",
    "bookmark-managers",
    "time-tracking-software",
    "forms-&-surveys",
    "signatures",
  ],
  projects: ["project-management", "task-management", "product-management"],
  sales: [
    "crm",
    "sales-&-crm",
    "contact-management",
    "people-&-contact-data",
    "company-data",
    "customer-appreciation",
  ],
  marketing: [
    "marketing-automation",
    "marketing",
    "email-newsletters",
    "social-media-marketing",
    "social-media-accounts",
    "ads-&-conversion",
    "drip-emails",
    "seo-&-ai-visibility",
    "reviews",
    "social-&-creator-data",
    "event-management",
  ],
  support: ["customer-support", "support"],
  data: [
    "analytics",
    "business-intelligence",
    "dashboards",
    "web-scraping-&-browser",
    "web-search-&-research",
    "market-data",
  ],
  finance: [
    "accounting",
    "payment-processing",
    "proposal-&-invoice-management",
    "ecommerce",
    "commerce",
    "fundraising",
    "taxes",
  ],
  design: ["images-&-design", "video-&-audio"],
  people: ["human-resources", "hr-talent-&-recruitment", "education", "online-courses"],
} satisfies Record<Exclude<IntegrationGroupId, "other">, readonly string[]>;

const OTHER_GROUPS: readonly IntegrationGroupId[] = ["other"];

const GROUP_BY_CATEGORY = new Map(
  Object.entries(CATEGORY_GROUPS).flatMap(([group, categories]) =>
    isIntegrationGroupId(group) ? categories.map((category) => [category, group] as const) : [],
  ),
);

export const groupsOf = (categories: readonly { id: string }[]) => {
  const groups = new Set(categories.flatMap(({ id }) => GROUP_BY_CATEGORY.get(id) ?? []));

  return groups.size > 0 ? [...groups] : OTHER_GROUPS;
};
