import { Card, CardContent, CardHeader, CardTitle } from "@components/ui/card"
import { useTranslation } from "@hooks/language-context"
import DataTable from "@userComponents/tables/dataTable"
import { getRecordsColumns } from "@userComponents/tables/recordsColumns"
import { getCompanySalesColumns } from "@userComponents/tables/companySalesColumns"
import { getItemSalesColumns } from "@userComponents/tables/itemSalesColumns"
import { useEffect, useMemo, useState } from "react"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@components/ui/tabs"
import { DatePicker } from "@userComponents/date-picker"
import { getBillsColumns } from "@userComponents/tables/billsColumns"
import { useErpStore, type PeriodType } from "../../store/useErpStore"

function getDefaultDateRange(): { start: string; end: string } {
    const now = new Date()
    const firstOfMonth = new Date(now.getFullYear(), now.getMonth(), 1)
    return {
        start: firstOfMonth.toISOString().split("T")[0],
        end: now.toISOString().split("T")[0],
    }
}

export default function RecordsCard() {
    const recordData = useErpStore((state) => state.records)
    const companySalesData = useErpStore((state) => state.companySales)
    const itemSalesData = useErpStore((state) => state.itemSales)
    const billsData = useErpStore((state) => state.bills)
    const fetchRecords = useErpStore((state) => state.fetchRecords)
    const fetchCompanySales = useErpStore((state) => state.fetchCompanySales)
    const fetchItemSales = useErpStore((state) => state.fetchItemSales)
    const fetchBills = useErpStore((state) => state.fetchBills)

    const [periodType, setPeriodType] = useState<PeriodType>("daily")
    const [dateRange, setDateRange] = useState<{ start: string; end: string }>(getDefaultDateRange)

    const { t, isRTL } = useTranslation()
    const recordColumns = useMemo(() => getRecordsColumns(t, isRTL), [t, isRTL])
    const companySalesColumns = useMemo(() => getCompanySalesColumns(t), [t])
    const itemSalesColumns = useMemo(() => getItemSalesColumns(t), [t])
    const billsColumns = useMemo(() => getBillsColumns(t), [t])

    useEffect(() => {
        void fetchRecords()
        void fetchBills()
    }, [fetchRecords, fetchBills])

    useEffect(() => {
        void fetchCompanySales(periodType)
    }, [fetchCompanySales, periodType])

    useEffect(() => {
        void fetchItemSales(dateRange.start, dateRange.end)
    }, [fetchItemSales, dateRange.start, dateRange.end])

    return (
        <Card>
            <CardHeader>
                <CardTitle>{t("records")}</CardTitle>
            </CardHeader>
            <CardContent>
                <p className="text-sm text-muted-foreground mb-4">{t("completeRecord")}</p>
                <Tabs defaultValue="records" className="w-full">
                    <TabsList variant="line">
                        <TabsTrigger value="records">{t("records")}</TabsTrigger>
                        <TabsTrigger value="bills">{t("bills")}</TabsTrigger>
                        <TabsTrigger value="companySales">{t("companySales")}</TabsTrigger>
                        <TabsTrigger value="itemSales">{t("itemSales")}</TabsTrigger>
                    </TabsList>
                    <TabsContent value="records">
                        <DataTable columns={recordColumns} data={recordData} />
                    </TabsContent>
                    <TabsContent value="bills">
                        <DataTable columns={billsColumns} data={billsData} />
                    </TabsContent>
                    <TabsContent value="companySales">
                        <div className="flex justify-between items-center mb-4">
                            <p className="text-sm text-muted-foreground">{t("companySalesSummary")}</p>
                            <Tabs value={periodType} onValueChange={(period: PeriodType) => setPeriodType(period)}>
                                <TabsList variant="line">
                                    <TabsTrigger value="daily">{t("daily")}</TabsTrigger>
                                    <TabsTrigger value="weekly">{t("weekly")}</TabsTrigger>
                                    <TabsTrigger value="monthly">{t("monthly")}</TabsTrigger>
                                </TabsList>
                            </Tabs>
                        </div>
                        <DataTable columns={companySalesColumns} data={companySalesData} groupBy={["period", "company_name"]} />
                    </TabsContent>
                    <TabsContent value="itemSales">
                        <div className="flex justify-between items-center mb-4 gap-4">
                            <p className="text-sm text-muted-foreground">{t("itemSalesPerformance")}</p>
                            <div className="flex items-center gap-2">
                                <div className="flex items-center gap-2">
                                    <span className="text-xs text-muted-foreground">{t("startDate")}</span>
                                    <DatePicker
                                        date={dateRange.start}
                                        setDate={(val) => setDateRange((prev) => ({ ...prev, start: val }))}
                                        className="w-36 h-8 text-xs standard-digits"
                                    />
                                </div>
                                <div className="flex items-center gap-2">
                                    <span className="text-xs text-muted-foreground">{t("endDate")}</span>
                                    <DatePicker
                                        date={dateRange.end}
                                        setDate={(val) => setDateRange((prev) => ({ ...prev, end: val }))}
                                        className="w-36 h-8 text-xs standard-digits"
                                    />
                                </div>
                            </div>
                        </div>
                        <DataTable columns={itemSalesColumns} data={itemSalesData} />
                    </TabsContent>
                </Tabs>
            </CardContent>
        </Card>
    )
}
