import { m } from "@reintersect/copy/messages";
import { menu } from "@todesktop/client-core";

type ApplicationMenuTemplate = Parameters<typeof menu.buildFromTemplate>[0]["template"];

const historyMenu = {
  label: m.notifications_desktop_menu_history(),
  submenu: [
    {
      label: m.common_actions_back(),
      accelerator: "CommandOrControl+[",
      click: () => window.history.back(),
    },
    {
      label: m.notifications_desktop_menu_forward(),
      accelerator: "CommandOrControl+]",
      click: () => window.history.forward(),
    },
  ],
} satisfies ApplicationMenuTemplate[number];

const defaultApplicationMenuTemplate = [
  { role: "appMenu" },
  { role: "editMenu" },
  { role: "viewMenu" },
  historyMenu,
  { role: "windowMenu" },
] satisfies ApplicationMenuTemplate;

export const initDesktopApplicationMenu = async () => {
  const applicationMenu = await menu.buildFromTemplate({
    template: defaultApplicationMenuTemplate,
  });

  await menu.setApplicationMenu({ menu: applicationMenu });
};
