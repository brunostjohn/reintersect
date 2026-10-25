interface PlatformNavigator {
  platform: string;
  maxTouchPoints: number;
  userAgentData?: { platform: string };
}

export const MAC_ATTRIBUTE = "data-mac";

export const isMacPlatform = ({ platform, maxTouchPoints, userAgentData }: PlatformNavigator) =>
  /mac/i.test(userAgentData?.platform ?? platform) && maxTouchPoints < 2;

export const MAC_PLATFORM_PROBE = `<script>(()=>{const n=navigator;const p=(n.userAgentData&&n.userAgentData.platform)||n.platform||"";if(/mac/i.test(p)&&n.maxTouchPoints<2)document.documentElement.setAttribute("${MAC_ATTRIBUTE}","")})()</script>`;
