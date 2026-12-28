import { Toaster } from 'sonner'
import { TabsNav } from "@userComponents/navBar"
import { LanguageProvider, useTranslation } from "@hooks/language-context"
import { Suspense, useEffect } from "react"
import { SettingsProvider } from "@hooks/settings-context"
import { ChangelogDialog } from '@userComponents/dialog/ChangelogDialog'
import { TopBar } from '@userComponents/topBar'
import { useErpStore } from "./store/useErpStore"
import { useSettingsStore } from "./store/useSettingsStore"
import Bills from "@pages/bills"
import Collection from "@pages/collection"
import Records from "@pages/records"
import Catalog from "@pages/catalog"

const TABS = {
  bills: Bills,
  collection: Collection,
  records: Records,
  catalog: Catalog,
} as const

type TabKey = keyof typeof TABS

function Main() {
  const activeTab = useErpStore((state) => state.activeTab)
  const setActiveTab = useErpStore((state) => state.setActiveTab)
  const theme = useSettingsStore((state) => state.settings.theme)
  const { isRTL } = useTranslation()

  useEffect(() => {
    return window.electron.onTabChange((tab: string) => {
      if (tab in TABS) {
        setActiveTab(tab)
      }
    })
  }, [setActiveTab])

  const ActivePage = TABS[(activeTab in TABS ? activeTab : "bills") as TabKey]

  return (
    <>
      <div className={`min-h-screen bg-background ${isRTL ? "rtl" : "ltr"}`} dir={isRTL ? "rtl" : "ltr"}>
        <TopBar />
        <TabsNav activeTab={activeTab} onTabChange={setActiveTab} />
        <main className="p-6">
          <Suspense fallback={null}>
            <ActivePage />
          </Suspense>
        </main>
      </div>
      <ChangelogDialog />
      <Toaster richColors theme={theme} position="top-center" />
    </>
  )
}

export default function App() {
  return (
    <SettingsProvider>
      <LanguageProvider>
        <Main />
      </LanguageProvider>
    </SettingsProvider>
  )
}
