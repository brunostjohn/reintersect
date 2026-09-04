const padded = (value: number) => String(value).padStart(2, "0");

export const attachmentTimestamp = () => {
  const at = new Date();
  const date = `${at.getFullYear()}-${padded(at.getMonth() + 1)}-${padded(at.getDate())}`;
  const time = `${padded(at.getHours())}-${padded(at.getMinutes())}-${padded(at.getSeconds())}`;

  return `${date} ${time}`;
};

export const pastedTextFileName = () => `Pasted text ${attachmentTimestamp()}.txt`;

export const screenshotFileName = () => `Screenshot ${attachmentTimestamp()}.png`;
