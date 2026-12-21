// Settings is split in three tabs. The tab lives in the address
// (`#/settings?tab=…`) so back / forward move between tabs and a link can
// open the one it talks about.
export const SETTINGS_TABS = ["basic", "playback", "advanced"] as const;
export type SettingsTab = (typeof SETTINGS_TABS)[number];

export const SETTINGS_TAB_LABELS: Record<SettingsTab, string> = {
  basic: "Basic",
  playback: "Playback",
  advanced: "Advanced",
};

export function parseSettingsTab(raw: string | null): SettingsTab {
  return SETTINGS_TABS.includes(raw as SettingsTab) ? (raw as SettingsTab) : "basic";
}

export function settingsPath(tab: SettingsTab): string {
  return tab === "basic" ? "/settings" : `/settings?tab=${tab}`;
}
