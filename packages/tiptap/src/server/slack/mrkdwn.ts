export const escapeMrkdwn = (text: string) =>
  text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");

export const mrkdwnLink = (url: string, label: string) =>
  `<${escapeMrkdwn(url).replaceAll("|", "%7C")}|${escapeMrkdwn(label)}>`;
