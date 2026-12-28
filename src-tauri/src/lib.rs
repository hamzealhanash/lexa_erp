mod db;
mod error;
mod models;
mod services;

use db::repositories::{
    add_collection, create_bill, create_company, create_contract, create_item, create_purchases,
    delete_company, delete_item, get_all_bills, get_all_collections, get_all_companies,
    get_all_contracts, get_all_items, get_all_unpaid_bills, get_company_sales, get_item_sales,
    get_purchases_by_bill_id, get_records,
};
use db::DbManager;
use services::backup::{export_database, get_database_size, import_database, reset_data};
use services::printer::print_bill;
use services::settings::{
    choose_and_save_profile_picture, get_app_version, get_settings, set_setting, SettingsService,
};
use services::updater::{check_for_updates, download_update, install_update, UpdateManager};
use std::sync::atomic::{AtomicBool, Ordering};
use tauri::menu::{Menu, MenuItem, PredefinedMenuItem, Submenu};
use tauri::{Emitter, Manager, WindowEvent};
use tauri_plugin_dialog::{DialogExt, MessageDialogButtons};

static FORCE_CLOSE: AtomicBool = AtomicBool::new(false);

fn build_app_menu(app: &tauri::AppHandle) -> tauri::Result<Menu<tauri::Wry>> {
    let fullscreen_item = MenuItem::with_id(app, "fullscreen", "Full Screen", true, Some("F11"))?;
    let reload_item = MenuItem::with_id(app, "reload", "Reload", true, Some("CmdOrCtrl+R"))?;
    let devtools_item = MenuItem::with_id(
        app,
        "devtools",
        "Toggle Developer Tools",
        true,
        Some("CmdOrCtrl+Shift+I"),
    )?;
    let exit_item = MenuItem::with_id(app, "exit", "Exit", true, None::<&str>)?;

    let view_menu = Submenu::with_items(
        app,
        "View",
        true,
        &[
            &fullscreen_item,
            &reload_item,
            &devtools_item,
            &PredefinedMenuItem::separator(app)?,
            &exit_item,
        ],
    )?;

    let bills_tab = MenuItem::with_id(app, "tab-bills", "Bills Tab", true, Some("CmdOrCtrl+1"))?;
    let collection_tab = MenuItem::with_id(
        app,
        "tab-collection",
        "Collection Tab",
        true,
        Some("CmdOrCtrl+2"),
    )?;
    let records_tab =
        MenuItem::with_id(app, "tab-records", "Records Tab", true, Some("CmdOrCtrl+3"))?;
    let catalog_tab =
        MenuItem::with_id(app, "tab-catalog", "Catalog Tab", true, Some("CmdOrCtrl+4"))?;

    let shortcuts_menu = Submenu::with_items(
        app,
        "Shortcuts",
        true,
        &[&bills_tab, &collection_tab, &records_tab, &catalog_tab],
    )?;

    Menu::with_items(app, &[&view_menu, &shortcuts_menu])
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_process::init())
        .setup(|app| {
            let is_dev = cfg!(debug_assertions);
            let use_temp_dir = std::env::var("LEXA_DEV_TEMP").is_ok_and(|v| v == "1");
            let app_data_dir = if is_dev && use_temp_dir {
                std::env::temp_dir().join("lexa-erp-dev")
            } else {
                app.path().app_data_dir()?
            };

            let settings = SettingsService::init(&app_data_dir)
                .map_err(|e| Box::new(e) as Box<dyn std::error::Error>)?;
            let current_version = app.package_info().version.to_string();
            let stored_version = settings.get_app_version_sync();
            if stored_version != current_version {
                let _ = settings.set_app_version_sync(&current_version);
            }

            let db = DbManager::init(&app_data_dir, is_dev)
                .map_err(|e| Box::new(e) as Box<dyn std::error::Error>)?;

            app.manage(settings);
            app.manage(db);
            app.manage(UpdateManager::default());

            let menu = build_app_menu(app.handle())?;
            app.set_menu(menu)?;

            #[cfg(debug_assertions)]
            if use_temp_dir {
                if let Some(window) = app.get_webview_window("main") {
                    window.open_devtools();
                }
            }

            #[cfg(not(debug_assertions))]
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.hide_menu();
            }

            Ok(())
        })
        .on_menu_event(|app, event| {
            let Some(window) = app.get_webview_window("main") else {
                return;
            };
            match event.id().as_ref() {
                "fullscreen" => {
                    if let Ok(is_fs) = window.is_fullscreen() {
                        let _ = window.set_fullscreen(!is_fs);
                    }
                }
                "reload" => {
                    let _ = window.eval("window.location.reload()");
                }
                "devtools" => {
                    #[cfg(debug_assertions)]
                    {
                        if window.is_devtools_open() {
                            window.close_devtools();
                        } else {
                            window.open_devtools();
                        }
                    }
                }
                "exit" => {
                    app.exit(0);
                }
                id => {
                    if let Some(tab) = id.strip_prefix("tab-") {
                        let _ = app.emit("on-tab-change", tab);
                    }
                }
            }
        })
        .on_window_event(|window, event| {
            if let WindowEvent::CloseRequested { api, .. } = event {
                if FORCE_CLOSE.load(Ordering::SeqCst) {
                    return;
                }
                api.prevent_close();

                let app_handle = window.app_handle().clone();
                let is_arabic = app_handle
                    .state::<SettingsService>()
                    .get_settings_sync()
                    .language
                    == "ar";

                let (title, message, yes_label, no_label) = if is_arabic {
                    ("خروج", "هل أنت متأكد من رغبتك في الخروج؟", "نعم", "لا")
                } else {
                    ("Exit", "Are you sure you want to exit?", "Yes", "No")
                };

                let win_clone = window.clone();
                app_handle
                    .dialog()
                    .message(message)
                    .title(title)
                    .buttons(MessageDialogButtons::OkCancelCustom(
                        yes_label.to_string(),
                        no_label.to_string(),
                    ))
                    .show(move |confirmed| {
                        if confirmed {
                            FORCE_CLOSE.store(true, Ordering::SeqCst);
                            let _ = win_clone.close();
                        }
                    });
            }
        })
        .invoke_handler(tauri::generate_handler![
            get_all_items,
            create_item,
            delete_item,
            get_records,
            get_company_sales,
            get_item_sales,
            create_bill,
            get_all_bills,
            get_all_unpaid_bills,
            create_purchases,
            get_purchases_by_bill_id,
            add_collection,
            get_all_collections,
            create_company,
            get_all_companies,
            delete_company,
            get_all_contracts,
            create_contract,
            get_settings,
            set_setting,
            choose_and_save_profile_picture,
            get_app_version,
            check_for_updates,
            download_update,
            install_update,
            print_bill,
            export_database,
            import_database,
            get_database_size,
            reset_data,
        ])
        .run(tauri::generate_context!())
        .expect("error while running Lexa ERP");
}
