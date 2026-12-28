import { useEffect, type ReactNode } from "react"
import { useSettingsStore } from "../../store/useSettingsStore"

export function SettingsProvider({ children }: { children: ReactNode }) {
    const isLoading = useSettingsStore((state) => state.isLoading)
    const loadSettings = useSettingsStore((state) => state.loadSettings)

    useEffect(() => {
        void loadSettings()
    }, [loadSettings])

    return <>{!isLoading && children}</>
}

export function useSettings() {
    const settings = useSettingsStore((state) => state.settings)
    const updateSetting = useSettingsStore((state) => state.updateSetting)
    const isLoading = useSettingsStore((state) => state.isLoading)

    return { settings, updateSetting, isLoading }
}
