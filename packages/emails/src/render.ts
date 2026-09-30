import type { ReactElement } from "react";
import { render, toPlainText } from "@react-email/render";
import { unwrapMsoGhosts } from "./mso";

export const renderEmail = async (email: ReactElement) => {
  const html = unwrapMsoGhosts(await render(email));

  return {
    html,
    text: toPlainText(html, {
      selectors: [
        { selector: "h1", options: { uppercase: false } },
        { selector: "h2", options: { uppercase: false } },
        { selector: "table", format: "block" },
        { selector: "tr", format: "block" },
        { selector: "td", format: "block" },
      ],
    }),
  };
};
