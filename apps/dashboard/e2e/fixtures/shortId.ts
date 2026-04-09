import { createId } from "@paralleldrive/cuid2";

const SHORT_ID_LENGTH = 8;

export const shortId = () => {
  const id = createId().slice(0, SHORT_ID_LENGTH);
  // replace x with a placeholder as tiptap content chokes when x is present due to the typograph plugin turning it
  // into a multiplication sign
  return id.replace(/x/g, "z");
};
