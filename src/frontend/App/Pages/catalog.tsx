import { toast } from "sonner"
import { Input } from "@components/ui/input"
import { Label } from "@components/ui/label"
import { Button } from "@components/ui/button"
import type { company, contract } from "@types"
import { useTranslation } from "@hooks/language-context"
import { Plus, Trash2, Building2, Package } from "lucide-react"
import { useEffect, useMemo, useState } from "react"
import { Card, CardContent, CardHeader, CardTitle } from "@components/ui/card"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@components/ui/tabs"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@components/ui/table"
import { Combobox, ComboboxContent, ComboboxEmpty, ComboboxInput, ComboboxItem, ComboboxList } from "@components/ui/combobox"
import { useErpStore } from "../../store/useErpStore"

type ContractOption = Omit<contract, "contract_id"> & { contract_id: number | "other" }

// ─────────────────────────────────────────────
// Companies Sub-Tab
// ─────────────────────────────────────────────
function CompaniesTab() {
    const { t } = useTranslation()
    const companies = useErpStore((state) => state.companies)
    const contracts = useErpStore((state) => state.contracts)
    const fetchCompanies = useErpStore((state) => state.fetchCompanies)
    const fetchContracts = useErpStore((state) => state.fetchContracts)
    const createCompany = useErpStore((state) => state.createCompany)
    const deleteCompany = useErpStore((state) => state.deleteCompany)
    const createContract = useErpStore((state) => state.createContract)

    const [form, setForm] = useState<{
        company_name: string
        contract_id: number | "other" | null
        extra_services: string
        new_contract_name?: string
        new_contract_percentage?: number
    }>({
        company_name: "",
        contract_id: null,
        extra_services: "",
    })

    const contractsById = useMemo(() => {
        const map = new Map<number, contract>()
        for (const ct of contracts) {
            if (ct.contract_id !== undefined) {
                map.set(ct.contract_id, ct)
            }
        }
        return map
    }, [contracts])

    const otherOption = useMemo<ContractOption>(
        () => ({ contract_id: "other", contract_name: t("other"), percentage: 0 }),
        [t]
    )

    const contractsWithOther = useMemo<ContractOption[]>(
        () => [
            ...contracts
                .filter((c): c is contract & { contract_id: number } => c.contract_id !== undefined)
                .map((c) => ({ ...c, contract_id: c.contract_id })),
            otherOption,
        ],
        [contracts, otherOption]
    )

    const selectedContract = useMemo<ContractOption | null>(() => {
        if (form.contract_id === "other") return otherOption
        if (form.contract_id === null) return null
        const found = contractsById.get(form.contract_id)
        return found && found.contract_id !== undefined
            ? { ...found, contract_id: found.contract_id }
            : null
    }, [contractsById, form.contract_id, otherOption])

    useEffect(() => {
        void Promise.all([fetchCompanies(), fetchContracts()])
    }, [fetchCompanies, fetchContracts])

    const handleSave = () => {
        if (!form.company_name.trim()) {
            toast.warning(t("enterCompanyName"))
            return
        }

        if (form.contract_id === "other") {
            if (!form.new_contract_name?.trim() || !form.new_contract_percentage) {
                toast.warning(t("enterContractInfo"))
                return
            }
        }

        const savePromise = (async () => {
            let finalContractId = typeof form.contract_id === "number" ? form.contract_id : 1

            if (form.contract_id === "other") {
                const newContractId = await createContract({
                    contract_name: form.new_contract_name!.trim(),
                    percentage: form.new_contract_percentage!,
                })
                finalContractId = Number(newContractId)
            }

            await createCompany({
                company_name: form.company_name.trim(),
                contract_id: finalContractId,
                extra_services: form.extra_services,
            })

            setForm({ company_name: "", contract_id: null, extra_services: "" })
        })()

        toast.promise(savePromise, {
            loading: t("savingCompany"),
            success: t("companySavedSuccess"),
            error: t("companySavedError"),
        })
    }

    const handleDelete = (id: number) => {
        toast.promise(deleteCompany(id), {
            loading: t("deletingCompany"),
            success: t("companyDeletedSuccess"),
            error: t("companyDeletedError"),
        })
    }

    return (
        <div className="space-y-6">
            <div className="bg-muted/40 rounded-xl p-5 border border-border space-y-4">
                <p className="text-sm text-muted-foreground font-medium">{t("addNewCompany")}</p>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    <div className="space-y-1.5">
                        <Label>{t("companyName")}</Label>
                        <Input
                            value={form.company_name}
                            onChange={e => setForm(p => ({ ...p, company_name: e.target.value }))}
                            placeholder={t("companyName")}
                            onKeyDown={e => e.key === "Enter" && handleSave()}
                        />
                    </div>
                    <div className="space-y-1.5">
                        <Label>{t("contract")}</Label>
                        <Combobox
                            items={contractsWithOther}
                            itemToStringLabel={(c: ContractOption) =>
                                c.contract_id === "other" ? c.contract_name : `${c.contract_name} (${c.percentage}%)`
                            }
                            value={selectedContract}
                            onValueChange={(c: ContractOption | null) =>
                                setForm(p => ({ ...p, contract_id: c?.contract_id ?? null }))
                            }
                        >
                            <ComboboxInput placeholder={t("selectContract")} showClear={!!selectedContract} />
                            <ComboboxContent>
                                <ComboboxEmpty>{t("noResults")}</ComboboxEmpty>
                                <ComboboxList>
                                    {contractsWithOther.map(c => (
                                        <ComboboxItem key={String(c.contract_id)} value={c}>
                                            <span>{c.contract_name}</span>
                                            {c.contract_id !== "other" && (
                                                <span className="ms-auto text-xs text-muted-foreground standard-digits">{c.percentage}%</span>
                                            )}
                                        </ComboboxItem>
                                    ))}
                                </ComboboxList>
                            </ComboboxContent>
                        </Combobox>
                    </div>

                    <div className="space-y-1.5">
                        <Label>{t("extraServices")}</Label>
                        <Input
                            value={form.extra_services}
                            onChange={e => setForm(p => ({ ...p, extra_services: e.target.value }))}
                            placeholder={t("extraServices")}
                        />
                    </div>

                    {form.contract_id === "other" && (
                        <>
                            <div className="space-y-1.5">
                                <Label>{t("newContractName")}</Label>
                                <Input
                                    value={form.new_contract_name || ""}
                                    onChange={e => setForm(p => ({ ...p, new_contract_name: e.target.value }))}
                                    placeholder={t("contractName")}
                                />
                            </div>
                            <div className="space-y-1.5">
                                <Label>{t("percentage")}</Label>
                                <Input
                                    type="number"
                                    value={form.new_contract_percentage || ""}
                                    onChange={e => {
                                        const val = Number(e.target.value)
                                        if (val >= 0 && val <= 100) {
                                            setForm(p => ({ ...p, new_contract_percentage: val }))
                                        }
                                    }}
                                    placeholder="0"
                                    className="standard-digits no-spinner"
                                />
                            </div>
                        </>
                    )}
                </div>
                <Button onClick={handleSave} className="gap-2">
                    <Plus className="w-4 h-4" />
                    {t("addCompany")}
                </Button>
            </div>

            <div className="rounded-xl border border-border overflow-hidden">
                <Table>
                    <TableHeader className="bg-muted/50">
                        <TableRow>
                            <TableHead>{t("companyName")}</TableHead>
                            <TableHead>{t("contract")}</TableHead>
                            <TableHead>{t("extraServices")}</TableHead>
                            <TableHead className="w-16" />
                        </TableRow>
                    </TableHeader>
                    <TableBody>
                        {companies.length === 0 ? (
                            <TableRow>
                                <TableCell colSpan={4} className="text-center text-muted-foreground h-20">
                                    {t("noResults")}
                                </TableCell>
                            </TableRow>
                        ) : (
                            companies.map(c => {
                                const ct = contractsById.get(c.contract_id)
                                return (
                                    <TableRow key={c.company_id}>
                                        <TableCell className="font-medium">{c.company_name}</TableCell>
                                        <TableCell className="text-muted-foreground">
                                            {ct ? `${ct.contract_name} (${ct.percentage}%)` : "—"}
                                        </TableCell>
                                        <TableCell className="text-muted-foreground">{c.extra_services || "—"}</TableCell>
                                        <TableCell>
                                            <Button
                                                variant="ghost"
                                                size="icon-sm"
                                                onClick={() => handleDelete(c.company_id!)}
                                                className="text-destructive hover:text-destructive hover:bg-destructive/10"
                                            >
                                                <Trash2 className="w-3.5 h-3.5" />
                                            </Button>
                                        </TableCell>
                                    </TableRow>
                                )
                            })
                        )}
                    </TableBody>
                </Table>
            </div>
        </div>
    )
}

// ─────────────────────────────────────────────
// Items Sub-Tab
// ─────────────────────────────────────────────
function ItemsTab() {
    const { t } = useTranslation()
    const items = useErpStore((state) => state.items)
    const companies = useErpStore((state) => state.companies)
    const fetchItems = useErpStore((state) => state.fetchItems)
    const fetchCompanies = useErpStore((state) => state.fetchCompanies)
    const createItem = useErpStore((state) => state.createItem)
    const deleteItem = useErpStore((state) => state.deleteItem)

    const [form, setForm] = useState<{ item_name: string; price: string; company_id: number }>({
        item_name: "",
        price: "",
        company_id: 1,
    })

    const selectedCompany = useMemo(
        () => companies.find(c => c.company_id === form.company_id) ?? null,
        [companies, form.company_id]
    )

    useEffect(() => {
        void Promise.all([fetchItems(), fetchCompanies()])
    }, [fetchItems, fetchCompanies])

    const handleSave = () => {
        if (!form.item_name.trim() || !form.company_id) {
            toast.warning(t("enterAllItemInfo"))
            return
        }
        const price = parseFloat(form.price)
        if (isNaN(price) || price < 0) {
            toast.warning(t("invalidPrice"))
            return
        }
        const savePromise = (async () => {
            await createItem({
                item_id: crypto.randomUUID(),
                item_name: form.item_name.trim(),
                price,
                company_id: form.company_id,
            })
            setForm({ item_name: "", price: "", company_id: 1 })
        })()
        toast.promise(savePromise, {
            loading: t("savingItem"),
            success: t("itemSavedSuccess"),
            error: t("itemSavedError"),
        })
    }

    const handleDelete = (id: string) => {
        toast.promise(deleteItem(id), {
            loading: t("deletingItem"),
            success: t("itemDeletedSuccess"),
            error: t("itemDeletedError"),
        })
    }

    return (
        <div className="space-y-6">
            <div className="bg-muted/40 rounded-xl p-5 border border-border space-y-4">
                <p className="text-sm text-muted-foreground font-medium">{t("addNewItem")}</p>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    <div className="space-y-1.5">
                        <Label>{t("item")}</Label>
                        <Input
                            value={form.item_name}
                            onChange={e => setForm(p => ({ ...p, item_name: e.target.value }))}
                            placeholder={t("item")}
                            onKeyDown={e => e.key === "Enter" && handleSave()}
                        />
                    </div>
                    <div className="space-y-1.5">
                        <Label>{t("price")}</Label>
                        <Input
                            value={form.price}
                            onChange={e => setForm(p => ({ ...p, price: e.target.value }))}
                            placeholder="0.00"
                            type="number"
                            min={0}
                            className="standard-digits"
                        />
                    </div>
                    <div className="space-y-1.5">
                        <Label>{t("companyName")}</Label>
                        <Combobox
                            items={companies}
                            itemToStringLabel={(c: company) => c.company_name}
                            value={selectedCompany}
                            onValueChange={(c: company | null) => setForm(p => ({ ...p, company_id: c?.company_id ?? 1 }))}
                        >
                            <ComboboxInput placeholder={t("selectCompany")} showClear={!!selectedCompany} />
                            <ComboboxContent>
                                <ComboboxEmpty>{t("noResults")}</ComboboxEmpty>
                                <ComboboxList>
                                    {companies.map(c => (
                                        <ComboboxItem key={c.company_id} value={c}>
                                            {c.company_name}
                                        </ComboboxItem>
                                    ))}
                                </ComboboxList>
                            </ComboboxContent>
                        </Combobox>
                    </div>
                </div>
                <Button onClick={handleSave} className="gap-2">
                    <Plus className="w-4 h-4" />
                    {t("addItem")}
                </Button>
            </div>

            <div className="rounded-xl border border-border overflow-hidden">
                <Table>
                    <TableHeader className="bg-muted/50">
                        <TableRow>
                            <TableHead>{t("item")}</TableHead>
                            <TableHead>{t("price")}</TableHead>
                            <TableHead>{t("companyName")}</TableHead>
                            <TableHead className="w-16" />
                        </TableRow>
                    </TableHeader>
                    <TableBody>
                        {items.length === 0 ? (
                            <TableRow>
                                <TableCell colSpan={4} className="text-center text-muted-foreground h-20">
                                    {t("noResults")}
                                </TableCell>
                            </TableRow>
                        ) : (
                            items.map(item => (
                                <TableRow key={item.item_id}>
                                    <TableCell className="font-medium">{item.item_name}</TableCell>
                                    <TableCell className="standard-digits">
                                        {item.price.toFixed(2)} {t("currency")}
                                    </TableCell>
                                    <TableCell className="text-muted-foreground">{item.company_name ?? "—"}</TableCell>
                                    <TableCell>
                                        <Button
                                            variant="ghost"
                                            size="icon-sm"
                                            onClick={() => handleDelete(item.item_id!)}
                                            className="text-destructive hover:text-destructive hover:bg-destructive/10"
                                        >
                                            <Trash2 className="w-3.5 h-3.5" />
                                        </Button>
                                    </TableCell>
                                </TableRow>
                            ))
                        )}
                    </TableBody>
                </Table>
            </div>
        </div>
    )
}

export default function CatalogCard() {
    const { t } = useTranslation()
    return (
        <Card>
            <CardHeader>
                <CardTitle>{t("catalog")}</CardTitle>
            </CardHeader>
            <CardContent>
                <Tabs defaultValue="companies" className="w-full">
                    <TabsList variant="line" className="mb-6">
                        <TabsTrigger value="companies" className="gap-2">
                            <Building2 className="w-4 h-4" />
                            {t("companies")}
                        </TabsTrigger>
                        <TabsTrigger value="items" className="gap-2">
                            <Package className="w-4 h-4" />
                            {t("items")}
                        </TabsTrigger>
                    </TabsList>
                    <TabsContent value="companies">
                        <CompaniesTab />
                    </TabsContent>
                    <TabsContent value="items">
                        <ItemsTab />
                    </TabsContent>
                </Tabs>
            </CardContent>
        </Card>
    )
}
