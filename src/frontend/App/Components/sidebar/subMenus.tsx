import { useState, useEffect, useCallback } from "react"
import { toast } from "sonner"
import { Input } from "@components/ui/input"
import { Label } from "@components/ui/label"
import { Switch } from "@components/ui/switch"
import { Button } from "@components/ui/button"
import { useSettings } from "@hooks/settings-context"
import { useTranslation } from "@hooks/language-context"
import { useErpStore } from "../../../store/useErpStore"
import {
    Check,
    DatabaseBackup,
    Download,
    Globe,
    HardDrive,
    HelpCircle,
    Loader2,
    Mail,
    Moon,
    RefreshCcw,
    Trash2,
    User,
    X,
    XCircle,
} from "lucide-react"
import { DrawerDescription, DrawerFooter, DrawerHeader, DrawerTitle } from "@components/ui/drawer"
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from "@components/ui/dialog"

function ProfileMenu({ onBack }: { onBack?: () => void }) {
    const { settings, updateSetting } = useSettings()
    const { t, isRTL } = useTranslation()

    const [draft, setDraft] = useState({
        username: settings.username,
        email: settings.email || "",
        profilePicture: settings.profilePicture || "",
    })

    useEffect(() => {
        setDraft({
            username: settings.username,
            email: settings.email || "",
            profilePicture: settings.profilePicture || "",
        })
    }, [settings.username, settings.email, settings.profilePicture])

    const isDirty =
        draft.username !== settings.username ||
        draft.email !== (settings.email || "") ||
        draft.profilePicture !== (settings.profilePicture || "")

    const handleSave = () => {
        updateSetting("username", draft.username)
        updateSetting("email", draft.email)
        updateSetting("profilePicture", draft.profilePicture)
        onBack?.()
    }

    const handleCancel = () => {
        setDraft({
            username: settings.username,
            email: settings.email || "",
            profilePicture: settings.profilePicture || "",
        })
        onBack?.()
    }

    const fields: { id: keyof typeof draft, icon: any, label: string, type: string }[] = [
        { id: "username", icon: User, label: t("username"), type: "text" },
        { id: "email", icon: Mail, label: t("email"), type: "email" },
        { id: "profilePicture", icon: User, label: t("profilePicture"), type: "file" },
    ]

    return (<>
        <DrawerHeader className={`border-b pb-6 ${isRTL ? "items-end" : "items-start"}`}>
            <DrawerTitle>{t("editProfile")}</DrawerTitle>
            <DrawerDescription>{t("updatePersonalInfo")}</DrawerDescription>
        </DrawerHeader>
        <div className="flex-1 overflow-y-auto">
            {fields.map((field) => (
                <div key={field.id} className={`flex items-center gap-4 rounded-lg p-3 transition-colors ${isRTL ? "flex-row-reverse" : "text-left"}`}>
                    {field.type === "file" && draft[field.id] ?
                        <img src={draft[field.id] as string} alt="Profile" className="w-10 h-10 rounded-full object-cover border" />
                        :
                        <div className="flex size-10 items-center justify-center rounded-full bg-muted">
                            <field.icon className="size-5 text-muted-foreground" />
                        </div>
                    }
                    <div className={`flex-1 flex flex-col gap-2 ${isRTL ? "items-end" : "items-start"}`}>
                        <Label htmlFor={field.id}>{field.label}</Label>
                        {field.type === "file" ? (
                            <div className={`flex gap-4 items-center ${isRTL ? "flex-row-reverse" : ""}`}>
                                <Button
                                    variant="outline"
                                    className="w-full"
                                    onClick={async () => {
                                        const newPath = await window.electron.chooseAndSaveProfilePicture();
                                        if (newPath) {
                                            setDraft(prev => ({ ...prev, [field.id]: newPath }))
                                        }
                                    }}
                                >
                                    {t("chooseProfilePicture")}
                                </Button>
                            </div>
                        ) : (
                            <Input
                                dir={isRTL ? "rtl" : "ltr"}
                                id={field.id}
                                type={field.type}
                                value={draft[field.id] as string}
                                onChange={(e: any) => setDraft(prev => ({ ...prev, [field.id]: e.target.value }))}
                            />
                        )}
                    </div>
                </div>
            ))}
        </div>
        <DrawerFooter className="border-t flex-row gap-2">
            <Button onClick={handleCancel} variant="outline" className="flex-1 gap-2">
                <X className="size-4" />
                {t("cancel")}
            </Button>
            <Button onClick={handleSave} disabled={!isDirty} className="flex-1 gap-2">
                <Check className="size-4" />
                {t("save")}
            </Button>
        </DrawerFooter>
    </>
    )
}

function PrivacyAndSecurityMenu() {
    const { t, isRTL } = useTranslation()
    return (
        <>
            <DrawerHeader className={`border-b pb-6 ${isRTL ? "items-end" : "items-start"}`}>
                <DrawerTitle>{t("privacyAndSecurity")}</DrawerTitle>
                <DrawerDescription>{t("password2FAandMore")}</DrawerDescription>
            </DrawerHeader>
        </>
    )
}

function DataAndStorageMenu({ onExportClick }: { onExportClick?: () => void }) {
    const { t, isRTL } = useTranslation()
    const [dbSize, setDbSize] = useState<string>("—")
    const [importing, setImporting] = useState(false)
    const [resetting, setResetting] = useState(false)
    const [confirmResetOpen, setConfirmResetOpen] = useState(false)

    const clearAllData = useErpStore((state) => state.clearAllData)
    const fetchItems = useErpStore((state) => state.fetchItems)
    const fetchCompanies = useErpStore((state) => state.fetchCompanies)
    const fetchContracts = useErpStore((state) => state.fetchContracts)
    const fetchBills = useErpStore((state) => state.fetchBills)
    const fetchUnpaidBills = useErpStore((state) => state.fetchUnpaidBills)
    const fetchRecords = useErpStore((state) => state.fetchRecords)

    const refreshDbSize = useCallback(async () => {
        try {
            const size = await window.electron.getDatabaseSize()
            setDbSize(size)
        } catch (error) {
            console.error("Failed to fetch database size:", error)
            setDbSize("—")
        }
    }, [])

    useEffect(() => {
        void refreshDbSize()
    }, [refreshDbSize])

    const handleImport = async () => {
        setImporting(true)
        try {
            const imported = await window.electron.importDatabase()
            if (imported) {
                await Promise.all([
                    fetchItems(),
                    fetchCompanies(),
                    fetchContracts(),
                    fetchBills(),
                    fetchUnpaidBills(),
                    fetchRecords(),
                    refreshDbSize(),
                ])
                toast.success(
                    isRTL ? "تم استيراد النسخة الاحتياطية بنجاح" : "Backup imported successfully"
                )
            }
        } catch (error) {
            console.error("Failed to import backup:", error)
            toast.error(
                isRTL ? "فشل استيراد النسخة الاحتياطية" : "Failed to import backup"
            )
        } finally {
            setImporting(false)
        }
    }

    const handleConfirmReset = async () => {
        setResetting(true)
        try {
            await window.electron.resetData()
            clearAllData()
            await refreshDbSize()
            setConfirmResetOpen(false)
            toast.success(
                isRTL ? "تم مسح جميع البيانات بنجاح" : "All data has been reset"
            )
        } catch (error) {
            console.error("Failed to reset data:", error)
            toast.error(
                isRTL ? "فشل مسح البيانات" : "Failed to reset data"
            )
        } finally {
            setResetting(false)
        }
    }

    return (
        <>
            <DrawerHeader className={`border-b pb-6 ${isRTL ? "items-end" : "items-start"}`}>
                <DrawerTitle>{t("dataAndStorage")}</DrawerTitle>
                <DrawerDescription>{t("dataAndStorageSettings")}</DrawerDescription>
            </DrawerHeader>
            <div className="flex-1 overflow-y-auto space-y-2 p-2">
                {/* Database size info */}
                <div className={`flex items-center gap-4 rounded-lg border bg-muted/40 p-3 ${isRTL ? "flex-row-reverse" : "text-left"}`}>
                    <div className="flex size-10 items-center justify-center rounded-full bg-muted">
                        <HardDrive className="size-5 text-muted-foreground" />
                    </div>
                    <div className={`flex-1 ${isRTL ? "text-end" : "text-start"}`}>
                        <p className="text-sm font-medium text-foreground">
                            {isRTL ? "حجم قاعدة البيانات" : "Database Size"}
                        </p>
                        <p className="text-xs text-muted-foreground">
                            {isRTL ? "إجمالي مساحة التخزين المستخدمة محلياً" : "Total local encrypted storage used"}
                        </p>
                    </div>
                    <span className="text-sm font-semibold tabular-nums standard-digits text-foreground">
                        {dbSize}
                    </span>
                </div>

                {/* Export backup */}
                <div className={`flex items-center gap-4 rounded-lg p-3 transition-colors ${isRTL ? "flex-row-reverse" : "text-left"}`}>
                    <div className="flex size-10 items-center justify-center rounded-full bg-muted">
                        <DatabaseBackup className="size-5 text-muted-foreground" />
                    </div>
                    <div className={`flex-1 ${isRTL ? "text-end" : "text-start"}`}>
                        <p className="text-sm font-medium text-foreground">{t("createBackup")}</p>
                        <p className="text-xs text-muted-foreground">
                            {isRTL ? "حفظ نسخة احتياطية من قاعدة البيانات" : "Save a portable copy of your database"}
                        </p>
                    </div>
                    <Button
                        onClick={() => {
                            if (onExportClick) onExportClick()
                        }}
                    >
                        <DatabaseBackup className="size-4" />
                        {t("exportBackup")}
                    </Button>
                </div>

                {/* Import backup */}
                <div className={`flex items-center gap-4 rounded-lg p-3 transition-colors ${isRTL ? "flex-row-reverse" : "text-left"}`}>
                    <div className="flex size-10 items-center justify-center rounded-full bg-muted">
                        <Download className="size-5 text-muted-foreground" />
                    </div>
                    <div className={`flex-1 ${isRTL ? "text-end" : "text-start"}`}>
                        <p className="text-sm font-medium text-foreground">{t("importBackup")}</p>
                        <p className="text-xs text-muted-foreground">
                            {isRTL ? "استعادة البيانات من ملف نسخة احتياطية" : "Restore data from an existing backup file"}
                        </p>
                    </div>
                    <Button onClick={handleImport} disabled={importing || resetting}>
                        {importing ? (
                            <Loader2 className="size-4 animate-spin" />
                        ) : (
                            <Download className="size-4" />
                        )}
                        {t("importBackup")}
                    </Button>
                </div>

                {/* Reset / delete all data */}
                <div className={`flex items-center gap-4 rounded-lg border border-destructive/30 bg-destructive/5 p-3 transition-colors ${isRTL ? "flex-row-reverse" : "text-left"}`}>
                    <div className="flex size-10 items-center justify-center rounded-full bg-red-600/20">
                        <XCircle className="size-5 text-red-500" />
                    </div>
                    <div className={`flex-1 ${isRTL ? "text-end" : "text-start"}`}>
                        <p className="text-sm font-medium text-foreground">{t("ResetData")}</p>
                        <p className="text-xs text-muted-foreground">{t("ResetDataDescription")}</p>
                    </div>
                    <Button
                        onClick={() => setConfirmResetOpen(true)}
                        variant="destructive"
                        disabled={importing || resetting}
                    >
                        <Trash2 className="size-4" />
                        {t("ResetData")}
                    </Button>
                </div>
            </div>

            <Dialog open={confirmResetOpen} onOpenChange={setConfirmResetOpen}>
                <DialogContent dir={isRTL ? "rtl" : "ltr"}>
                    <DialogHeader className={isRTL ? "text-right" : "text-left"}>
                        <DialogTitle>{t("ResetData")}</DialogTitle>
                        <DialogDescription>
                            {isRTL
                                ? "هل أنت متأكد؟ سيتم حذف جميع الفواتير والأصناف والشركات والعقود والتحصيلات نهائياً ولا يمكن التراجع عن هذا الإجراء."
                                : "Are you sure? This will permanently delete all bills, items, companies, contracts, and collections. This action cannot be undone."}
                        </DialogDescription>
                    </DialogHeader>
                    <DialogFooter className="gap-2">
                        <Button
                            variant="outline"
                            onClick={() => setConfirmResetOpen(false)}
                            disabled={resetting}
                        >
                            {t("cancel")}
                        </Button>
                        <Button
                            variant="destructive"
                            onClick={handleConfirmReset}
                            disabled={resetting}
                            className="gap-2"
                        >
                            {resetting ? (
                                <Loader2 className="size-4 animate-spin" />
                            ) : (
                                <Trash2 className="size-4" />
                            )}
                            {t("ResetData")}
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </>
    )
}

function AppearanceMenu() {
    const { settings, updateSetting } = useSettings()
    const { t, isRTL } = useTranslation()
    return (
        <>
            <DrawerHeader className={`border-b pb-6 ${isRTL ? "items-end" : "items-start"}`}>
                <DrawerTitle>{t("appearance")}</DrawerTitle>
                <DrawerDescription>{t("themeAndDisplaySettings")}</DrawerDescription>
            </DrawerHeader>
            <div className="flex-1 overflow-y-auto">
                <div className={`flex items-center gap-4 rounded-lg p-3 transition-colors ${isRTL ? "flex-row-reverse" : "text-left"}`}>
                    <div className="flex size-10 items-center justify-center rounded-full bg-muted">
                        <Moon className="size-5 text-muted-foreground" />
                    </div>
                    <div className={`flex-1 ${isRTL ? "text-end" : "text-start"}`}>
                        <p className="text-sm font-medium text-foreground">{t("darkTheme")}</p>
                        <p className="text-xs text-muted-foreground">{t("themeAndDisplaySettings")}</p>
                    </div>
                    <Switch checked={settings.theme === "dark"}
                        onCheckedChange={(checked) => updateSetting("theme", checked ? "dark" : "light")}
                        className={isRTL ? "rotate-180" : ""} />
                </div>
                <div className={`flex items-center gap-4 rounded-lg p-3 transition-colors ${isRTL ? "flex-row-reverse" : "text-left"}`}>
                    <div className="flex size-10 items-center justify-center rounded-full bg-muted">
                        <Globe className="size-5 text-muted-foreground" />
                    </div>
                    <div className={`flex-1 ${isRTL ? "text-end" : "text-start"}`}>
                        <p className="text-sm font-medium text-foreground">{t("language")}</p>
                        <p className="text-xs text-muted-foreground">{t("changeLanguage")}</p>
                    </div>
                    <div className="flex bg-muted/50 rounded-lg p-1">
                        <Button
                            variant={settings.language === "en" ? "default" : "ghost"}
                            size="sm"
                            className="h-7 px-3 text-xs"
                            onClick={() => updateSetting("language", "en")}>
                            English
                        </Button>
                        <Button
                            variant={settings.language === "ar" ? "default" : "ghost"}
                            size="sm"
                            className="h-7 px-3 text-xs"
                            onClick={() => updateSetting("language", "ar")}>
                            العربية
                        </Button>
                    </div>
                </div>
            </div>
        </>
    )
}

function HelpAndSupportMenu() {
    const { t, isRTL } = useTranslation()
    const [version, setVersion] = useState("")
    const [status, setStatus] = useState<"idle" | "checking" | "update-available" | "downloading" | "downloaded" | "up-to-date" | "error">("idle")
    const [downloadPercent, setDownloadPercent] = useState(0)
    useEffect(() => {
        const fetchVersion = async () => {
            try {
                const appVersion = await window.electron.getAppVersion()
                setVersion(appVersion)
            } catch (error) {
                setStatus("error")
                console.error("Error fetching version:", error)
            }
        }
        fetchVersion()

        return window.electron.onUpdateDownloadProgress((progress) => {
            if (progress && typeof progress.percent === 'number') {
                setDownloadPercent(progress.percent)
            }
        })
    }, [])

    const { updateSetting } = useSettings()
    const checkForUpdates = async () => {
        setStatus("checking")
        setDownloadPercent(0)
        try {
            const updateStatus = await window.electron.checkForUpdates()
            if (updateStatus.status === "up-to-date") {
                setStatus("up-to-date")
            } else if (updateStatus.status === "update-available") {
                setStatus("update-available")
                if (updateStatus.releaseNotes) {
                    updateSetting("pendingChangelog", updateStatus.releaseNotes);
                }
            } else if (updateStatus.status === "error") {
                setStatus("error")
            }
        } catch (error) {
            setStatus("error")
            console.error("Error checking for updates:", error)
        }
    }

    const downloadAvailableUpdate = async () => {
        setStatus("downloading")
        try {
            const downloadStatus = await window.electron.downloadUpdate()
            if (downloadStatus.status === "downloaded") {
                setStatus("downloaded")
            } else if (downloadStatus.status === "error") {
                setStatus("error")
            }
        } catch (error) {
            setStatus("error")
            console.error("Error downloading update:", error)
        }
    }

    const installAndRestart = () => {
        window.electron.installUpdate()
    }
    return (
        <>
            <DrawerHeader className={`border-b pb-6 ${isRTL ? "items-end" : "items-start"}`}>
                <DrawerTitle>{t("helpAndSupport")}</DrawerTitle>
                <DrawerDescription>{t("getHelpOrContactUs")}</DrawerDescription>
            </DrawerHeader>

            <div className={`flex items-center gap-4 rounded-lg p-3 transition-colors ${isRTL ? "flex-row-reverse" : "text-left"}`}>
                <div className="flex size-10 items-center justify-center rounded-full bg-muted">
                    <HelpCircle className="size-5 text-muted-foreground" />
                </div>
                <div className={`flex-1 ${isRTL ? "text-end" : "text-start"}`}>
                    <p className="text-sm font-medium text-foreground">{t("helpAndSupport")}</p>
                    <p className="text-xs text-muted-foreground">{t("getHelpOrContactUs")}</p>
                </div>
            </div>
            <div className={`flex flex-col gap-2 rounded-lg p-3 transition-colors ${status === "up-to-date" ? "bg-green-500/10 border border-green-100/20" : status === "error" ? "bg-destructive/10 border border-destructive/20" : (status === "downloading" || status === "update-available") ? "bg-primary/10 border border-primary/20" : ""}`}>
                <div className={`flex items-center gap-4 ${isRTL ? "flex-row-reverse" : "text-left"}`}>
                    <div className="flex size-10 items-center justify-center rounded-full bg-muted">
                        <RefreshCcw className={`size-5 text-muted-foreground`} />
                    </div>
                    <div className={`flex-1 ${isRTL ? "text-end" : "text-start"}`}>
                        <p className="text-sm font-medium text-foreground">{t("checkForUpdates")}</p>
                        <div className="flex flex-col gap-0.5">
                            <p className="text-xs text-muted-foreground">{t("youAreOnVersion")} {version}</p>
                        </div>
                    </div>

                    <Button variant="default"
                        size="sm"
                        onClick={status === "downloaded" ? installAndRestart : status === "update-available" ? downloadAvailableUpdate : checkForUpdates}
                        disabled={status === "checking" || status === "downloading"}
                        className={`transition-all duration-300 ${status === "up-to-date"
                            ? "bg-green-500/40 border-green-500 text-green-950 dark:text-green-50 hover:bg-green-500/60"
                            : status === "error"
                                ? "bg-red-500/30 border-red-500 text-red-950 dark:text-red-50 hover:bg-red-500/60"
                                : "bg-primary text-primary-foreground hover:bg-primary/60"
                            }`}>
                        {status === "checking" ? (
                            <div className="flex items-center gap-2">
                                <RefreshCcw className="size-3 animate-spin-reverse" />
                                <span>{t("checkingForUpdates")}</span>
                            </div>
                        ) : status === "update-available" ? (
                            <div className="flex items-center gap-1.5 animate-pulse">
                                <Check className="size-3.5" />
                                <span>{t("downloadUpdate")}</span>
                            </div>
                        ) : status === "downloading" ? (
                            <div className="flex items-center gap-2">
                                <RefreshCcw className="size-3 animate-spin-reverse" />
                                <span>{t("downloadingUpdate")} ({downloadPercent}%)</span>
                            </div>
                        ) : status === "downloaded" ? (
                            <div className="flex items-center gap-1.5 animate-pulse">
                                <Check className="size-3.5" />
                                <span>{t("installRestart")}</span>
                            </div>
                        ) : status === "up-to-date" ? (
                            <div className="flex items-center gap-1.5">
                                <Check className="size-3.5" />
                                <span>{t("youAreAllUpdated")}</span>
                            </div>
                        ) : status === "error" ? (
                            <div className="flex items-center gap-1.5">
                                <X className="size-3.5" />
                                <span>{t("errorCheckingForUpdates")}</span>
                            </div>
                        ) : (
                            t("checkForUpdates")
                        )}
                    </Button>
                </div>

                {status === "downloading" && (
                    <div className="w-full bg-secondary h-1 mt-2 rounded">
                        <div className="bg-primary h-1 rounded transition-all duration-300" style={{ width: `${downloadPercent}%` }}></div>
                    </div>
                )}
            </div>
        </>
    )
}

export { ProfileMenu, PrivacyAndSecurityMenu, DataAndStorageMenu, AppearanceMenu, HelpAndSupportMenu }
