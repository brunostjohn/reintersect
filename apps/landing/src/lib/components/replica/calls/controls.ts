const ICON_BUTTON = "inline-flex shrink-0 items-center justify-center whitespace-nowrap";

const PILL_SHELL = "shadow-md backdrop-blur-lg backdrop-saturate-150 dark:backdrop-brightness-75";

export const PILL = `${ICON_BUTTON} ${PILL_SHELL} size-12 rounded-full border border-card-foreground/15 bg-primary-foreground/90 text-primary dark:bg-muted`;

export const PILL_ACTIVE = `${ICON_BUTTON} ${PILL_SHELL} size-12 rounded-full border border-transparent bg-primary text-primary-foreground`;

export const DEVICE_PILL = `flex h-12 items-stretch rounded-full ${PILL_SHELL} border border-card-foreground/15 bg-primary-foreground/90 text-primary dark:bg-muted`;

export const DEVICE_PILL_OFF = `flex h-12 items-stretch rounded-full ${PILL_SHELL} border border-destructive/25 bg-destructive/15 text-destructive dark:bg-destructive/30 dark:text-red-400`;

export const SEGMENT = `${ICON_BUTTON} h-full w-12 rounded-l-full rounded-r-none pl-1 text-primary`;

export const SEGMENT_OFF = `${ICON_BUTTON} h-full w-12 rounded-l-full rounded-r-none pl-1 text-destructive dark:text-red-400`;

export const DEVICE_CHEVRON = `${ICON_BUTTON} h-full w-8 rounded-l-none rounded-r-full bg-card-foreground/[0.06] pr-1 text-muted-foreground`;

export const DEVICE_CHEVRON_OFF = `${ICON_BUTTON} h-full w-8 rounded-l-none rounded-r-full bg-destructive/10 pr-1 text-destructive dark:text-red-400`;

export const LEAVE_PRIMARY = `${ICON_BUTTON} h-full gap-2 rounded-l-full rounded-r-none bg-destructive py-2 pl-6 pr-4 text-sm font-medium text-destructive-foreground`;

export const LEAVE_CHEVRON = `${ICON_BUTTON} h-full w-9 rounded-l-none rounded-r-full bg-destructive pr-1 text-destructive-foreground shadow-[inset_0_0_0_999px_rgb(0_0_0/0.14)]`;

export const TRAY = `${ICON_BUTTON} size-10 rounded-full text-primary`;

export const TRAY_OFF = `${ICON_BUTTON} size-10 rounded-full bg-muted/50 text-muted-foreground`;

export const TRAY_LEAVE = `${ICON_BUTTON} size-10 rounded-full bg-destructive p-0 text-destructive-foreground`;
