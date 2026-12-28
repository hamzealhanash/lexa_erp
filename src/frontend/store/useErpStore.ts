import { create } from 'zustand';
import type {
    bill,
    collection,
    company,
    contract,
    item,
    purchase,
    ViewCompanySale,
    ViewItemSale,
    ViewRecord,
} from '@types';

export type PeriodType = 'daily' | 'weekly' | 'monthly';

interface ErpState {
    // UI navigation
    activeTab: string;
    setActiveTab: (tab: string) => void;

    // Cached entities
    items: item[];
    companies: company[];
    contracts: contract[];
    bills: bill[];
    unpaidBills: bill[];
    records: ViewRecord[];
    companySales: ViewCompanySale[];
    itemSales: ViewItemSale[];

    // Fetchers
    fetchItems: () => Promise<void>;
    fetchCompanies: () => Promise<void>;
    fetchContracts: () => Promise<void>;
    fetchBills: () => Promise<void>;
    fetchUnpaidBills: () => Promise<void>;
    fetchRecords: () => Promise<void>;
    fetchCompanySales: (periodType: PeriodType) => Promise<void>;
    fetchItemSales: (startDate: string, endDate: string) => Promise<void>;

    // Mutations (keep affected slices synchronized)
    createItem: (newItem: item) => Promise<string>;
    deleteItem: (id: string) => Promise<void>;
    createCompany: (newCompany: company) => Promise<number | string>;
    deleteCompany: (id: number) => Promise<void>;
    createContract: (newContract: contract) => Promise<number | string>;
    createBillWithPurchases: (newBill: bill, purchases: Omit<purchase, 'bill_id'>[]) => Promise<number>;
    addCollection: (data: collection) => Promise<void>;
    clearAllData: () => void;
}

export const useErpStore = create<ErpState>((set, get) => ({
    activeTab: 'bills',
    setActiveTab: (tab) => set({ activeTab: tab }),

    items: [],
    companies: [],
    contracts: [],
    bills: [],
    unpaidBills: [],
    records: [],
    companySales: [],
    itemSales: [],

    fetchItems: async () => {
        try {
            const items = await window.electron.getAllItems();
            set({ items });
        } catch (error) {
            console.error('Failed to fetch items:', error);
        }
    },

    fetchCompanies: async () => {
        try {
            const companies = await window.electron.getAllCompanies();
            set({ companies });
        } catch (error) {
            console.error('Failed to fetch companies:', error);
        }
    },

    fetchContracts: async () => {
        try {
            const contracts = await window.electron.getAllContracts();
            set({ contracts });
        } catch (error) {
            console.error('Failed to fetch contracts:', error);
        }
    },

    fetchBills: async () => {
        try {
            const bills = await window.electron.getAllBills();
            set({ bills });
        } catch (error) {
            console.error('Failed to fetch bills:', error);
        }
    },

    fetchUnpaidBills: async () => {
        try {
            const unpaidBills = await window.electron.getAllUnpaidBills();
            set({ unpaidBills });
        } catch (error) {
            console.error('Failed to fetch unpaid bills:', error);
        }
    },

    fetchRecords: async () => {
        try {
            const records = await window.electron.getRecords();
            set({ records });
        } catch (error) {
            console.error('Failed to fetch records:', error);
        }
    },

    fetchCompanySales: async (periodType) => {
        try {
            const companySales = await window.electron.getCompanySales(periodType);
            set({ companySales });
        } catch (error) {
            console.error('Failed to fetch company sales:', error);
        }
    },

    fetchItemSales: async (startDate, endDate) => {
        try {
            const itemSales = await window.electron.getItemSales(startDate, endDate);
            set({ itemSales });
        } catch (error) {
            console.error('Failed to fetch item sales:', error);
        }
    },

    createItem: async (newItem) => {
        const id = await window.electron.createItem(newItem);
        await get().fetchItems();
        return id;
    },

    deleteItem: async (id) => {
        await window.electron.deleteItem(id);
        set((state) => ({ items: state.items.filter((i) => i.item_id !== id) }));
    },

    createCompany: async (newCompany) => {
        const id = await window.electron.createCompany(newCompany);
        await get().fetchCompanies();
        return id;
    },

    deleteCompany: async (id) => {
        await window.electron.deleteCompany(id);
        set((state) => ({
            companies: state.companies.filter((c) => c.company_id !== id),
            items: state.items.filter((i) => i.company_id !== id),
        }));
    },

    createContract: async (newContract) => {
        const id = await window.electron.createContract(newContract);
        await get().fetchContracts();
        return id;
    },

    createBillWithPurchases: async (newBill, purchases) => {
        const newBillId = Number(await window.electron.createBill(newBill));
        await window.electron.createPurchases(
            purchases.map((p) => ({ ...p, bill_id: newBillId }))
        );
        await Promise.all([get().fetchBills(), get().fetchRecords()]);
        return newBillId;
    },

    addCollection: async (data) => {
        await window.electron.addCollection(data);
        await Promise.all([get().fetchUnpaidBills(), get().fetchRecords()]);
    },

    clearAllData: () =>
        set({
            items: [],
            companies: [],
            contracts: [],
            bills: [],
            unpaidBills: [],
            records: [],
            companySales: [],
            itemSales: [],
        }),
}));
