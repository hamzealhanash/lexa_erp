import { invoke } from '@tauri-apps/api/core';
import { listen, type UnlistenFn } from '@tauri-apps/api/event';
import type {
    bill,
    collection,
    company,
    contract,
    item,
    prinData,
    purchase,
    UpdateStatus,
    UserSettings,
    ViewCompanySale,
    ViewItemSale,
    ViewRecord,
} from '@types';

type UpdateProgress = { percent: number; transferred: number; total: number };

/**
 * Centralized Tauri command invoker with consistent error propagation.
 */
async function invokeCommand<T>(command: string, args?: Record<string, unknown>): Promise<T> {
    try {
        return await invoke<T>(command, args);
    } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        console.error(`[TauriBridge] Command "${command}" failed:`, message);
        throw new Error(message);
    }
}

/**
 * Subscribes to a Tauri backend event and returns a synchronous unsubscribe function
 * that safely handles unsubscribing even before the async listener registration resolves.
 */
function subscribeEvent<T>(eventName: string, callback: (payload: T) => void): () => void {
    let disposed = false;
    let unlisten: UnlistenFn | null = null;

    listen<T>(eventName, (event) => {
        if (!disposed) {
            callback(event.payload);
        }
    })
        .then((fn) => {
            if (disposed) {
                fn();
            } else {
                unlisten = fn;
            }
        })
        .catch((error) => {
            console.error(`[TauriBridge] Failed to listen to "${eventName}":`, error);
        });

    return () => {
        disposed = true;
        if (unlisten) {
            unlisten();
            unlisten = null;
        }
    };
}

export function createDesktopApi(): Window['electron'] {
    return {
        // Items & records
        getAllItems: () => invokeCommand<item[]>('get_all_items'),
        createItem: (item: item) => invokeCommand<string>('create_item', { item }),
        deleteItem: (id: string) => invokeCommand<boolean>('delete_item', { id }),

        // Records / Sales
        getRecords: () => invokeCommand<ViewRecord[]>('get_records'),
        getCompanySales: (dateFilterType: string) =>
            invokeCommand<ViewCompanySale[]>('get_company_sales', { dateFilterType }),
        getItemSales: (startDate: string, endDate: string) =>
            invokeCommand<ViewItemSale[]>('get_item_sales', { startDate, endDate }),

        // Bills
        createBill: (bill: bill) => invokeCommand<number>('create_bill', { bill }),
        getAllBills: () => invokeCommand<bill[]>('get_all_bills'),
        getAllUnpaidBills: () => invokeCommand<bill[]>('get_all_unpaid_bills'),

        // Purchases
        createPurchases: (purchases: purchase[]) =>
            invokeCommand<void>('create_purchases', { purchases }),
        getPerchesByBillId: (id: number) =>
            invokeCommand<purchase[]>('get_purchases_by_bill_id', { id }),

        // Collections
        addCollection: (collection: collection) =>
            invokeCommand<number>('add_collection', { collection }),
        getAllCollections: () => invokeCommand<collection[]>('get_all_collections'),

        // Companies & Contracts (Catalog)
        createCompany: (company: company) =>
            invokeCommand<number>('create_company', { company }),
        getAllCompanies: () => invokeCommand<company[]>('get_all_companies'),
        deleteCompany: (id: number) => invokeCommand<boolean>('delete_company', { id }),
        getAllContracts: () => invokeCommand<contract[]>('get_all_contracts'),
        createContract: (contract: contract) =>
            invokeCommand<number>('create_contract', { contract }),

        // Settings
        getSettings: () => invokeCommand<UserSettings>('get_settings'),
        setSetting: (key: string, value: unknown) =>
            invokeCommand<boolean>('set_setting', { key, value }),
        chooseAndSaveProfilePicture: () =>
            invokeCommand<string | null>('choose_and_save_profile_picture'),
        getAppVersion: () => invokeCommand<string>('get_app_version'),

        // Updates
        checkForUpdates: () => invokeCommand<UpdateStatus>('check_for_updates'),
        downloadUpdate: () => invokeCommand<UpdateStatus>('download_update'),
        installUpdate: () => {
            void invokeCommand<void>('install_update');
        },
        onUpdateDownloadProgress: (callback: (progress: UpdateProgress) => void) =>
            subscribeEvent<UpdateProgress>('update-download-progress', callback),

        // Print
        printBill: (data: prinData) =>
            invokeCommand<{ success: boolean; error?: string }>('print_bill', { data }),

        // Backup & Restore
        exportDatabase: () => invokeCommand<boolean>('export_database'),
        importDatabase: () => invokeCommand<boolean>('import_database'),
        getDatabaseSize: () => invokeCommand<string>('get_database_size'),
        resetData: () => invokeCommand<string>('reset_data'),

        // Shortcuts
        onTabChange: (callback: (tab: string) => void) =>
            subscribeEvent<string>('on-tab-change', callback),
    };
}

export function initDesktopBridge(): void {
    if (typeof window !== 'undefined' && !window.electron) {
        window.electron = createDesktopApi();
    }
}

initDesktopBridge();
