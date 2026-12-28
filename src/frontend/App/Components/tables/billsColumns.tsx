import type { ColumnDef } from "@tanstack/react-table"
import type { bill } from "@types"
import { Button } from "@components/ui/button"
import { toast } from "sonner"

export const getBillsColumns = (t: (key: string) => string): ColumnDef<bill>[] => [
    {
        accessorKey: "bill_id",
        header: t("billId"),
    },
    {
        accessorKey: "seller",
        header: t("seller"),
    },
    {
        accessorKey: "store_name",
        header: t("storeName"),
    },
    {
        accessorKey: "total_bill",
        header: t("totalAmount"),
        cell: (info) => (
            <span className="standard-digits">{info.getValue() as number} {t("currency")}</span>
        )
    },
    {
        id: "action",
        header: t("action"),
        cell: (info) => {
            const bill = info.row.original;
            return (
                <Button
                    variant="default"
                    size="sm"
                    onClick={() => {
                        const printPromise = (async () => {
                            const perches = await window.electron.getPerchesByBillId(bill.bill_id!);
                            const result = await window.electron.printBill({ bill, perches });
                            if (!result.success) {
                                const errMsg = result.error || "Unknown print error";
                                console.error("[Print] Failed:", errMsg);
                                throw new Error(errMsg);
                            }
                            return result;
                        })();

                        toast.promise(printPromise, {
                            loading: t("printingBill"),
                            success: t("billPrintedSuccess"),
                            error: (err) => {
                                const detail = err instanceof Error ? err.message : String(err);
                                console.error("[Print] Error:", detail);
                                return `${t("billPrintedError")}: ${detail}`;
                            },
                        })
                    }}>
                    {t("printTheBill")}
                </Button>
            )
        }
    }
]