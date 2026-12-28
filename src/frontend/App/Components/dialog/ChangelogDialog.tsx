import { useState, useEffect } from "react";
import {
    Dialog,
    DialogContent,
    DialogHeader,
    DialogTitle,
    DialogFooter,
} from "@components/ui/dialog";
import { Button } from "@components/ui/button";
import { useSettings } from "@hooks/settings-context";
import { useTranslation } from "@hooks/language-context";
import { Sparkles } from "lucide-react";

export function ChangelogDialog() {
    const { settings, updateSetting } = useSettings();
    const { t, isRTL } = useTranslation();
    const [isOpen, setIsOpen] = useState(false);
    const [changelog, setChangelog] = useState("");
    const [currentVersion, setCurrentVersion] = useState("");

    useEffect(() => {
        const checkUpdate = async () => {
            const appVersion = await window.electron.getAppVersion();
            setCurrentVersion(appVersion);

            // If we have a pending changelog and the version just changed
            if (settings.lastSeenVersion && settings.lastSeenVersion !== "0.0.0" && settings.lastSeenVersion !== appVersion && settings.pendingChangelog) {
                setChangelog(settings.pendingChangelog);
                setIsOpen(true);
            }

            // Sync versions and clear the pending changelog since we're handling it now
            if (settings.lastSeenVersion !== appVersion) {
                updateSetting("lastSeenVersion", appVersion);
                if (settings.pendingChangelog) {
                    updateSetting("pendingChangelog", "");
                }
            }
        };

        checkUpdate();
    }, [settings.lastSeenVersion, settings.pendingChangelog]);

    return (
        <Dialog open={isOpen} onOpenChange={setIsOpen}>
            <DialogContent className="max-w-2xl max-h-[80vh] overflow-hidden flex flex-col">
                <DialogHeader className={`border-b pb-4 ${isRTL ? "text-right" : "text-left"}`}>
                    <div className={`flex items-center gap-2 ${isRTL ? "flex-row-reverse" : ""}`}>
                        <Sparkles className="size-5 text-yellow-500 animate-pulse" />
                        <DialogTitle className="text-xl">
                            {t("whatsNew")} {currentVersion}
                        </DialogTitle>
                    </div>
                </DialogHeader>

                <div className={`flex-1 overflow-y-auto py-6 prose dark:prose-invert max-w-none ${isRTL ? "text-right" : "text-left"}`}
                    dir={isRTL ? "rtl" : "ltr"}
                    dangerouslySetInnerHTML={{ __html: changelog || t("noReleaseNotesAvailable") }}
                />

                <DialogFooter className="border-t pt-4">
                    <Button onClick={() => setIsOpen(false)} className="w-full sm:w-auto">
                        {t("awesome")}
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}
