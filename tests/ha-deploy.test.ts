import { describe, expect, it } from "vitest";
// @ts-expect-error: a plain .mjs development script without types
import { withoutModuleUrl } from "../scripts/ha-deploy.mjs";

const URL = "/local/nova-poshta-card/nova-poshta-card.js?v=abc123";

describe("withoutModuleUrl", () => {
  it("leaves a configuration without the old card untouched", () => {
    const config = "default_config:\n\nfrontend:\n  themes: !include_dir_merge_named themes\n";
    expect(withoutModuleUrl(config)).toBe(config);
  });

  it("removes the line and the keys it leaves empty", () => {
    const config = `default_config:\n\nfrontend:\n  extra_module_url:\n    - ${URL}\n`;
    expect(withoutModuleUrl(config)).toBe("default_config:\n\n");
  });

  it("keeps other modules and other frontend settings", () => {
    const config = `frontend:\n  themes: !include themes.yaml\n  extra_module_url:\n    - /local/other.js\n    - ${URL}\nsensor:\n  - platform: rest\n`;
    expect(withoutModuleUrl(config)).toBe(
      "frontend:\n  themes: !include themes.yaml\n  extra_module_url:\n    - /local/other.js\nsensor:\n  - platform: rest\n",
    );
  });

  it("drops an emptied extra_module_url but keeps a frontend block that has more", () => {
    const config = `frontend:\n  extra_module_url:\n    - ${URL}\n  themes: !include themes.yaml\n`;
    expect(withoutModuleUrl(config)).toBe("frontend:\n  themes: !include themes.yaml\n");
  });
});
