import { Label } from "@components/ui/label"
import { Input } from "@components/ui/input"
import { Button } from "@components/ui/button"
import { useTranslation } from "@hooks/language-context"
import { useState, useMemo, useCallback, memo, useEffect, useRef } from "react"
import { Plus, Trash2, Save, Receipt, Calendar, Tag } from "lucide-react"
import type { item, billRow, bill } from "@types"
import { Card, CardContent, CardHeader, CardTitle } from "@components/ui/card"
import { Item, ItemContent, ItemDescription, ItemTitle } from "@components/ui/item"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@components/ui/table"
import { Combobox, ComboboxContent, ComboboxEmpty, ComboboxInput, ComboboxItem, ComboboxList } from "@/src/frontend/components/ui/combobox"
import { toast } from "sonner"
import { format } from "date-fns"
import { useVirtualizer } from "@tanstack/react-virtual"
import { useErpStore } from "../../store/useErpStore"

type BillItemRow = item & { _rowId: string }

interface OptimizedBillRowProps extends billRow {
    item: BillItemRow
    selectedItem: item | null
}

const BillRow = memo(({ item, selectedItem, onUpdate, onSelectItem, onRemove, canRemove, t, isRTL, availableItems }: OptimizedBillRowProps) => {
    const rowId = item._rowId

    const handleValueChange = (i: item | null) => {
        if (i) {
            onSelectItem(rowId, {
                item_id: i.item_id || "",
                item_name: i.item_name,
                price: i.price,
                company_name: i.company_name || "",
            })
        } else {
            onSelectItem(rowId, {
                item_id: "",
                item_name: "",
                price: 0,
                company_name: "",
            })
        }
    }

    return (
        <TableRow className="border-b border-border select-none">
            <TableCell className="py-3 px-4 min-w-50">
                <Combobox
                    items={availableItems}
                    itemToStringLabel={(i: item) => i.item_name}
                    value={selectedItem}
                    onValueChange={handleValueChange}>
                    <ComboboxInput placeholder={t("item")} showClear={!!item.item_name} />
                    <ComboboxContent className={`${isRTL ? "ml-100" : ""}`}>
                        <ComboboxEmpty>{t("noItemsFound")}</ComboboxEmpty>
                        <ComboboxList>
                            {availableItems.map((i: item) => (
                                <ComboboxItem key={i.item_id} value={i}>
                                    <Item size="xs" className="p-0">
                                        <ItemContent>
                                            <ItemTitle className="whitespace-nowrap">{i.item_name}</ItemTitle>
                                            <ItemDescription>{i.company_name}</ItemDescription>
                                        </ItemContent>
                                    </Item>
                                    <span className={`text-sm text-primary font-medium ms-auto flex items-center gap-1 standard-digits ${isRTL ? "flex-row-reverse" : "flex-row"}`}>
                                        <span>{i.price.toFixed(2)}</span>
                                        <span>{t("currency")}</span>
                                    </span>
                                </ComboboxItem>
                            ))}
                        </ComboboxList>
                    </ComboboxContent>
                </Combobox>
            </TableCell>
            <TableCell className="py-3 px-4">
                <Input
                    placeholder={t("companyName")}
                    value={item.company_name || ""}
                    onChange={event => onUpdate(rowId, "company_name", event.target.value)}
                    className="bg-input border-border"
                />
            </TableCell>
            <TableCell className="py-3 px-4">
                <Input
                    type="number"
                    placeholder="0"
                    value={item.quantity || ""}
                    onChange={event => onUpdate(rowId, "quantity", Number(event.target.value))}
                    className="bg-input border-border w-24 no-spinner"
                />
            </TableCell>
            <TableCell className="py-3 px-4">
                <Input
                    type="number"
                    placeholder={`0.00 ${t("currency")}`}
                    value={item.price || ""}
                    onChange={event => onUpdate(rowId, "price", Number(event.target.value))}
                    className="bg-input border-border w-24 no-spinner"
                />
            </TableCell>
            <TableCell className="py-3 px-4">
                <Input
                    value={` ${item.total_price} ${t("currency")}`}
                    disabled
                    className="bg-muted border-border w-24 tabular-nums"
                />
            </TableCell>
            <TableCell className="py-3 px-4 text-center">
                <Button
                    variant="ghost"
                    size="icon"
                    onClick={() => onRemove(rowId)}
                    disabled={!canRemove}
                    className="text-destructive hover:text-destructive hover:bg-destructive/10">
                    <Trash2 className="h-4 w-4" />
                </Button>
            </TableCell>
        </TableRow>
    )
})

const createEmptyRow = (): BillItemRow => ({
    _rowId: crypto.randomUUID(),
    item_id: "",
    item_name: "",
    seller: "",
    company_name: "",
    quantity: 0,
    price: 0,
    total_price: 0,
})

const populateItemsList = (): BillItemRow[] => Array.from({ length: 50 }, createEmptyRow)

export default function BillsCard() {
    const { t, isRTL } = useTranslation()

    const availableItems = useErpStore((state) => state.items)
    const bills = useErpStore((state) => state.bills)
    const fetchItems = useErpStore((state) => state.fetchItems)
    const fetchBills = useErpStore((state) => state.fetchBills)
    const createBillWithPurchases = useErpStore((state) => state.createBillWithPurchases)

    const billId = useMemo(
        () => (bills.length > 0 ? bills[bills.length - 1].bill_id || 1 : 1),
        [bills]
    )

    const itemsByName = useMemo(() => {
        const map = new Map<string, item>()
        for (const i of availableItems) {
            map.set(i.item_name, i)
        }
        return map
    }, [availableItems])

    const scrollRef = useRef<HTMLDivElement>(null)
    const [itemsList, setItemsList] = useState<BillItemRow[]>(populateItemsList)
    const [header, setHeader] = useState({
        store_name: "",
        location: "",
        seller: "",
    })

    const virtualizer = useVirtualizer({
        count: itemsList.length,
        getScrollElement: () => scrollRef.current,
        estimateSize: () => 50,
    })

    useEffect(() => {
        void fetchItems()
        void fetchBills()
    }, [fetchItems, fetchBills])

    const addItem = useCallback(() => setItemsList(prev => [...prev, createEmptyRow()]), [])

    const updateItem = useCallback((id: number | string, field: keyof item, value: string | number) => {
        setItemsList(prev => prev.map(row => {
            if (row._rowId === id) {
                const updated = { ...row, [field]: value }
                if (field === "quantity" || field === "price") {
                    updated.total_price = Number(updated.quantity) * Number(updated.price)
                }
                return updated
            }
            return row
        }))
    }, [])

    const selectItem = useCallback((id: number | string, selected: Partial<item>) => {
        setItemsList(prev => prev.map(row => {
            if (row._rowId === id) {
                const updated = { ...row, ...selected }
                updated.total_price = Number(updated.quantity) * Number(updated.price)
                return updated
            }
            return row
        }))
    }, [])

    const removeItem = useCallback((id: number | string) => {
        setItemsList(prev => prev.length > 1 ? prev.filter(i => i._rowId !== id) : prev)
    }, [])

    const totalQuantity = useMemo(() => itemsList.reduce((sum, row) => sum + Number(row.quantity), 0), [itemsList])
    const grandTotal = useMemo(() => itemsList.reduce((sum, row) => sum + (row.total_price ?? 0), 0), [itemsList])

    const handleSaveBill = async () => {
        const validItems = itemsList.filter(row => row.item_name !== "" && row.item_id)
        if (validItems.length === 0) {
            toast.warning(t("noItems"))
            return
        }
        if (!header.store_name || !header.seller) {
            toast.warning(t("fillAllFields"))
            return
        }
        const billData: bill = {
            issue_date: format(new Date(), "yyyy-MM-dd HH:mm"),
            location: header.location,
            total_bill: grandTotal,
            total_quantity: totalQuantity,
            store_name: header.store_name,
            seller: header.seller,
        }

        const savePromise = (async () => {
            const purchases = validItems.map(row => ({
                item_id: row.item_id || "",
                quantity: row.quantity || 0,
                price: row.price,
                total_price: row.total_price,
            }))
            await createBillWithPurchases(billData, purchases)
            setHeader({
                store_name: "",
                location: "",
                seller: "",
            })
            setItemsList(populateItemsList())
        })()

        toast.promise(savePromise, {
            loading: t("savingBill"),
            success: t("billSavedSuccess"),
            error: t("billSavedError"),
        })
    }

    const virtualItems = virtualizer.getVirtualItems()

    return (
        <Card>
            <CardHeader>
                <CardTitle className="flex items-center justify-between select-none">
                    <span>{t("billsEntry")}</span>
                    <Button className="bg-primary hover:bg-primary/90" onClick={handleSaveBill}>
                        <Save className="h-4 w-4 me-2" />
                        {t("saveBill")}
                    </Button>
                </CardTitle>
            </CardHeader>
            <CardContent>
                <div className="space-y-8">
                    <p className="select-none text-sm text-muted-foreground mb-4">{t("enterMainBillInfo")}</p>
                    <div className="grid grid-cols-4 gap-4">
                        <Item variant="muted">
                            <Receipt />
                            <ItemContent>
                                <ItemTitle className="select-none">{t("billId")}</ItemTitle>
                                <ItemDescription className="standard-digits">{billId}</ItemDescription>
                            </ItemContent>
                        </Item>
                        <Item variant="muted">
                            <Calendar />
                            <ItemContent>
                                <ItemTitle className="select-none">{t("issueDate")}</ItemTitle>
                                <ItemDescription className={`standard-digits ${isRTL ? "text-end" : "text-start"}`} dir="ltr">{format(new Date(), "yyyy/MM/dd hh:mm aa")}</ItemDescription>
                            </ItemContent>
                        </Item>
                        <Item variant="muted">
                            <Tag />
                            <ItemContent>
                                <ItemTitle className="select-none">{t("totalQuantity")}</ItemTitle>
                                <ItemDescription className="standard-digits">{totalQuantity}</ItemDescription>
                            </ItemContent>
                        </Item>
                        <Item variant="muted">
                            <Tag />
                            <ItemContent>
                                <ItemTitle className="select-none">{t("grandTotal")}</ItemTitle>
                                <ItemDescription className="standard-digits">{grandTotal} {t("currency")} </ItemDescription>
                            </ItemContent>
                        </Item>

                        <div className="space-y-2">
                            <Label className="text-sm pl-1 font-medium text-foreground">{t("store")}</Label>
                            <Input
                                placeholder={t("store")}
                                value={header.store_name}
                                onChange={(e) => setHeader(prev => ({ ...prev, store_name: e.target.value }))}
                                className="bg-input border-border"
                            />
                        </div>
                        <div className="space-y-2">
                            <Label className="text-sm pl-1 font-medium text-foreground">{t("location")}</Label>
                            <Input
                                placeholder={t("location")}
                                value={header.location}
                                onChange={(e) => setHeader(prev => ({ ...prev, location: e.target.value }))}
                                className="bg-input border-border"
                            />
                        </div>
                        <div className="space-y-2">
                            <Label className="text-sm pl-1 font-medium text-foreground">{t("seller")}</Label>
                            <Input
                                placeholder={t("seller")}
                                value={header.seller}
                                onChange={(e) => setHeader(prev => ({ ...prev, seller: e.target.value }))}
                                className="bg-input border-border"
                            />
                        </div>
                    </div>
                    <div className="space-y-10 bg-background dark:bg-background rounded-xl p-5">
                        <div className="flex items-center justify-between">
                            <p className="text-sm text-muted-foreground select-none">{t("addMultipleItems")}</p>
                            <Button onClick={addItem} variant="outline" size="sm">
                                <Plus className="h-4 w-4 me-2" />
                                {t("addItem")}
                            </Button>
                        </div>
                        <div ref={scrollRef} className="max-h-100 overflow-auto relative">
                            <Table>
                                <TableHeader className="sticky top-0 bg-background z-10 shadow-sm">
                                    <TableRow>
                                        <TableHead className="py-3 px-4 text-sm font-medium text-muted-foreground select-none text-start">
                                            {t("item")}
                                        </TableHead>
                                        <TableHead className="py-3 px-4 text-sm font-medium text-muted-foreground select-none text-start">
                                            {t("companyName")}
                                        </TableHead>
                                        <TableHead className="py-3 px-4 text-sm font-medium text-muted-foreground select-none text-start">
                                            {t("quantity")}
                                        </TableHead>
                                        <TableHead className="py-3 px-4 text-sm font-medium text-muted-foreground select-none text-start">
                                            {t("price")}
                                        </TableHead>
                                        <TableHead className="py-3 px-4 text-sm font-medium text-muted-foreground select-none text-start">
                                            {t("totalPrice")}
                                        </TableHead>
                                        <TableHead className="py-3 px-4 text-sm font-medium text-muted-foreground select-none text-center">
                                            {t("action")}
                                        </TableHead>
                                    </TableRow>
                                </TableHeader>
                                <TableBody>
                                    {virtualItems.length > 0 && (
                                        <TableRow style={{ height: `${virtualItems[0].start}px` }} className="hover:bg-transparent" />
                                    )}
                                    {virtualItems.map((virtualRow) => {
                                        const rowItem = itemsList[virtualRow.index]
                                        return (
                                            <BillRow
                                                key={virtualRow.key}
                                                item={rowItem}
                                                selectedItem={itemsByName.get(rowItem.item_name) ?? null}
                                                onUpdate={updateItem}
                                                onSelectItem={selectItem}
                                                onRemove={removeItem}
                                                canRemove={itemsList.length > 1}
                                                t={t}
                                                isRTL={isRTL}
                                                availableItems={availableItems}
                                            />
                                        )
                                    })}
                                    {virtualItems.length > 0 && (
                                        <TableRow
                                            style={{
                                                height: `${virtualizer.getTotalSize() - virtualItems[virtualItems.length - 1].end}px`,
                                            }}
                                            className="hover:bg-transparent"
                                        />
                                    )}
                                </TableBody>
                            </Table>
                        </div>
                    </div>
                </div>
            </CardContent>
        </Card>
    )
}
