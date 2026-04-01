import { createId } from "@paralleldrive/cuid2";

const SHORT_ID_LENGTH = 8;

export const shortId = () => createId().slice(0, SHORT_ID_LENGTH);
