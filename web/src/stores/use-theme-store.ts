import { create } from "zustand";

export type ThemeName = "light" | "dark";

type ThemeStore = {
    theme: ThemeName;
};

export const useThemeStore = create<ThemeStore>()(() => ({ theme: "dark" }));
