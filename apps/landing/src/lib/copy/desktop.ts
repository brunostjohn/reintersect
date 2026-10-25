export const DESKTOP_DOWNLOAD_HREF = "https://reinte.rs/desktop";

export const DESKTOP_COPY: {
  title: string;
  description: string;
  shareImageAlt: string;
  heading: string;
  lead: string;
  download: string;
  macNote: string;
  otherLine: string;
  otherLink: string;
  markdownPlatform: string;
  facts: readonly { id: "notifications" | "window" | "updates"; title: string; body: string }[];
} = {
  title: "Download for Mac - Reintersect",
  description:
    "Reintersect for Mac puts your team chat in its own window, with notifications from macOS, your unread count in the Dock, and updates that install themselves.",
  shareImageAlt: "The Reintersect app icon above “Reintersect for Mac”.",
  heading: "Reintersect for Mac",
  lead: "Your team chat in its own window, away from your browser tabs.",
  download: "Download for Mac",
  macNote: "Sign in with the account you use on the web.",
  otherLine: "Reintersect for Mac runs on macOS. Open this page on a Mac to download it.",
  otherLink: "Use Reintersect in your browser",
  markdownPlatform: "Reintersect for Mac runs on macOS.",
  facts: [
    {
      id: "notifications",
      title: "Notifications from macOS",
      body: "New messages for you show up as Mac notifications, and the Dock shows your unread count.",
    },
    {
      id: "window",
      title: "Its own window",
      body: "Reintersect gets its own place in the Dock and in Command-Tab, away from your browser tabs.",
    },
    {
      id: "updates",
      title: "Updates itself",
      body: "New versions install on their own, so it always matches the web app.",
    },
  ],
};
