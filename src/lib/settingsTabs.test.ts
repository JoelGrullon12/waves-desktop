import { describe, expect, it } from "vitest";
import { parseSettingsTab, settingsPath } from "@/lib/settingsTabs";

describe("settings tabs", () => {
  it("reads a known tab from the address", () => {
    expect(parseSettingsTab("playback")).toBe("playback");
    expect(parseSettingsTab("advanced")).toBe("advanced");
  });

  it("opens the basic tab without one or with an unknown one", () => {
    expect(parseSettingsTab(null)).toBe("basic");
    expect(parseSettingsTab("sync")).toBe("basic");
  });

  it("builds the address of each tab", () => {
    expect(settingsPath("basic")).toBe("/settings");
    expect(settingsPath("advanced")).toBe("/settings?tab=advanced");
  });
});
