import translationsJson from "@app/Assets/translations.json"
import { useCallback, type ReactNode } from "react"
import type { Language, Translations } from "@types"
import { useSettingsStore } from "../../store/useSettingsStore"

const translations: Translations = translationsJson

export function LanguageProvider({ children }: { children: ReactNode }) {
    return <>{children}</>
}

export function useTranslation() {
    const language = useSettingsStore((state) => state.settings.language)
    const setLanguageStore = useSettingsStore((state) => state.setLanguage)

    const setLanguage = useCallback(
        (lang: Language) => {
            void setLanguageStore(lang)
        },
        [setLanguageStore]
    )

    const t = useCallback(
        (key: string): string => {
            const entry = translations[key]
            return entry?.[language] || key
        },
        [language]
    )

    const isRTL = language === "ar"

    return { language, setLanguage, t, isRTL }
}
