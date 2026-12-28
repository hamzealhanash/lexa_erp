import { useState, useEffect } from "react";
import {
    Dialog,
    DialogContent,
    DialogHeader,
    DialogTitle,
    DialogFooter,
    DialogDescription,
} from "@components/ui/dialog";
import { Button } from "@components/ui/button";
import { useTranslation } from "@/src/frontend/App/Hooks/language-context";
import { Label } from "@/src/frontend/components/ui/label";
import { Input } from "@/src/frontend/components/ui/input";
import { Check, Database, X } from "lucide-react";

export default function ExportDatabase({ open, onOpenChange }: { open: boolean, onOpenChange: (open: boolean) => void }) {
    const { t, isRTL } = useTranslation()


    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent>
                <DialogHeader>
                    <DialogTitle>{t("exportDatabase")}</DialogTitle>
                    <DialogDescription>{t("exportDatabaseDescription")}</DialogDescription>
                </DialogHeader>
                <div className="space-y-4">
                    <div className="flex items-center gap-4 rounded-lg p-3 transition-colors">
                        <div className="flex-1 flex flex-col gap-2">
                            <Label></Label>
                            <Input
                                dir={isRTL ? "rtl" : "ltr"}
                            />

                        </div>
                    </div>
                    <DialogFooter className="border-t flex-row gap-2">
                        <Button variant="outline" className="flex-1 gap-2">
                            <X className="size-4" />
                            {t("cancel")}
                        </Button>
                        <Button type="submit" className="flex-1 gap-2">
                            <Check className="size-4" />
                            {t("save")}
                        </Button>
                    </DialogFooter>
                </div>
            </DialogContent>
        </Dialog>
    )
}