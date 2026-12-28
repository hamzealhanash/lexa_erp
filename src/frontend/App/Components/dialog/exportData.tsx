import { useState, useEffect } from "react"
import { toast } from "sonner"
import { Button } from "@components/ui/button"
import { Download, ShieldCheck, Loader2 } from "lucide-react"
import {
    Dialog,
    DialogContent,
    DialogHeader,
    DialogTitle,
    DialogDescription,
    DialogFooter,
} from "@components/ui/dialog"
import { useTranslation } from "@hooks/language-context"

export default function ExportDataDialog({
    open,
    onOpenChange,
}: {
    open: boolean
    onOpenChange: (open: boolean) => void
}) {
    const { t, isRTL } = useTranslation()
    const [exporting, setExporting] = useState(false)

    useEffect(() => {
        if (open) setExporting(false)
    }, [open])

    const handleExport = async () => {
        setExporting(true)
        try {
            const exported = await window.electron.exportDatabase()
            if (exported) {
                toast.success(t("exportDatabaseBackupSuccess"))
                onOpenChange(false)
            }
        } catch (error) {
            console.error("Failed to export database:", error)
            toast.error(t("exportDatabaseBackupError"))
        } finally {
            setExporting(false)
        }
    }

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent dir={isRTL ? "rtl" : "ltr"}>
                <DialogHeader className={isRTL ? "text-right" : "text-left"}>
                    <DialogTitle>{t("exportBackup")}</DialogTitle>
                    <DialogDescription>
                        {isRTL
                            ? "قم بتصدير قاعدة البيانات الخاصة بك كملف احتياطي (.db)."
                            : "Export your database to a portable backup file (.db)."}
                    </DialogDescription>
                </DialogHeader>

                <div className="space-y-4">
                    <div className="flex items-start gap-3 rounded-lg border bg-muted/50 p-4">
                        <ShieldCheck className="size-5 shrink-0 text-primary mt-0.5" />
                        <div className="space-y-1 text-sm">
                            <p className="font-medium text-foreground">
                                {isRTL ? "تشفير قاعدة البيانات نشط" : "Database encryption is active"}
                            </p>
                            <p className="text-muted-foreground text-xs">
                                {isRTL
                                    ? "يتم تشفير قاعدة البيانات محلياً تلقائياً باستخدام SQLCipher ومفتاح النظام. ملف النسخة الاحتياطية المُصدَّر يكون غير مشفر لسهولة الاستعادة."
                                    : "Your live database is automatically encrypted at rest with SQLCipher using your OS keychain. Exported backups are saved unencrypted so they can be restored cleanly."}
                            </p>
                        </div>
                    </div>
                </div>

                <DialogFooter className="gap-2">
                    <Button
                        variant="outline"
                        onClick={() => onOpenChange(false)}
                        disabled={exporting}
                    >
                        {t("cancel")}
                    </Button>
                    <Button onClick={handleExport} disabled={exporting} className="gap-2">
                        {exporting ? (
                            <Loader2 className="size-4 animate-spin" />
                        ) : (
                            <Download className="size-4" />
                        )}
                        {t("exportBackup")}
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    )
}
