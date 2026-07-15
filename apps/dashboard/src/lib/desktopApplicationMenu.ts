import { menu } from "@todesktop/client-core";

type ApplicationMenuTemplate = Parameters<typeof menu.buildFromTemplate>[0]["template"];

const historyMenu = {
  label: "History",
  submenu: [
    {
      label: "Back",
      accelerator: "CommandOrControl+[",
      click: () => window.history.back(),
    },
    {
      label: "Forward",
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
