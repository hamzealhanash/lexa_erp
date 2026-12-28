import { create } from 'zustand';
import type { Language, UserSettings } from '@types';

const DEFAULT_SETTINGS: UserSettings = {
    profilePicture: undefined,
    email: '',
    username: 'User',
    theme: 'dark',
    language: 'en',
    lastSeenVersion: undefined,
    pendingChangelog: undefined,
};

function applyTheme(theme: UserSettings['theme']) {
    if (typeof document === 'undefined') return;
    const root = document.documentElement;
    root.classList.remove('light', 'dark');
    root.classList.add(theme);
}

interface SettingsState {
    settings: UserSettings;
    isLoading: boolean;
    initialized: boolean;
    loadSettings: () => Promise<void>;
    updateSetting: <K extends keyof UserSettings>(key: K, value: UserSettings[K]) => Promise<void>;
    setLanguage: (language: Language) => Promise<void>;
}

export const useSettingsStore = create<SettingsState>((set, get) => ({
    settings: DEFAULT_SETTINGS,
    isLoading: true,
    initialized: false,

    loadSettings: async () => {
        if (get().initialized) return;
        try {
            const storedSettings = await window.electron.getSettings();
            if (storedSettings) {
                set({ settings: storedSettings, initialized: true });
                applyTheme(storedSettings.theme);
            } else {
                set({ initialized: true });
                applyTheme(DEFAULT_SETTINGS.theme);
            }
        } catch (error) {
            console.error('Failed to load settings:', error);
            set({ initialized: true });
            applyTheme(DEFAULT_SETTINGS.theme);
        } finally {
            set({ isLoading: false });
        }
    },

    updateSetting: async (key, value) => {
        const previous = get().settings;
        const next = { ...previous, [key]: value };
        set({ settings: next });

        if (key === 'theme') {
            applyTheme(value as UserSettings['theme']);
        }

        try {
            await window.electron.setSetting(key, value);
        } catch (error) {
            console.error(`Failed to save setting ${String(key)}:`, error);
            set({ settings: previous });
            if (key === 'theme') {
                applyTheme(previous.theme);
            }
        }
    },

    setLanguage: (language) => get().updateSetting('language', language),
}));
