import { m } from "@reintersect/copy/messages";

const padded = (value: number) => String(value).padStart(2, "0");

export const attachmentTimestamp = () => {
  const at = new Date();
  const date = `${at.getFullYear()}-${padded(at.getMonth() + 1)}-${padded(at.getDate())}`;
  const time = `${padded(at.getHours())}-${padded(at.getMinutes())}-${padded(at.getSeconds())}`;

  return `${date} ${time}`;
};

export const pastedTextFileName = () =>
  m.agents_attachment_pasted_text_file_name({ timestamp: attachmentTimestamp() });

export const screenshotFileName = () =>
  m.agents_attachment_screenshot_file_name({ timestamp: attachmentTimestamp() });
