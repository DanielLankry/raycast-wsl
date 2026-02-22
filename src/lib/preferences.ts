import { getPreferenceValues } from "@raycast/api";

interface Preferences {
  defaultDistro: string;
  workingDirectory: string;
  shellType: "bash" | "zsh" | "fish";
}

export function getPrefs(): Preferences {
  const raw = getPreferenceValues<Preferences>();
  return {
    defaultDistro: raw.defaultDistro?.trim() || "",
    workingDirectory: raw.workingDirectory?.trim() || "~",
    shellType: raw.shellType || "bash",
  };
}
