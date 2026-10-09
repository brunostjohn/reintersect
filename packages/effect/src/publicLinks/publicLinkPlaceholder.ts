import { isPublicLinkTokenShape } from "#schema/publicLinkUrls";

export const isPublicLinkPlaceholder = (token: string) => !isPublicLinkTokenShape(token);
