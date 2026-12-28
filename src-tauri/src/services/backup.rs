use crate::db::DbManager;
use crate::error::{AppError, AppResult};
use crate::services::settings::SettingsService;
use rusqlite::Connection;
use std::fs;
use std::path::PathBuf;
use tauri_plugin_dialog::DialogExt;

fn escape_sql_path(path: &std::path::Path) -> String {
    path.to_string_lossy().replace('\'', "''")
}

#[tauri::command]
pub async fn export_database(
    app: tauri::AppHandle,
    db: tauri::State<'_, DbManager>,
    settings: tauri::State<'_, SettingsService>,
) -> AppResult<bool> {
    let lang = settings.get_settings_sync().language;
    let title = if lang == "ar" {
        "تصدير البيانات"
    } else {
        "Export Backup"
    };

    let (tx, rx) = tokio::sync::oneshot::channel();
    app.dialog()
        .file()
        .set_title(title)
        .set_file_name("lexa_erp_backup.db")
        .add_filter("SQLite Database", &["db", "sqlite"])
        .save_file(move |file_path| {
            let _ = tx.send(file_path);
        });

    let Some(target) = rx
        .await
        .map_err(|_| AppError::Validation("Dialog closed".to_string()))?
    else {
        return Ok(false);
    };

    let dest_path = target
        .into_path()
        .map_err(|e| AppError::Validation(format!("Invalid destination path: {e}")))?;

    db.with_conn(move |conn| {
        conn.pragma_update(None, "wal_checkpoint", "TRUNCATE")?;

        if dest_path.exists() {
            fs::remove_file(&dest_path)?;
        }

        // SQLCipher does not support sqlite3_backup on encrypted DBs; use sqlcipher_export instead
        let escaped_dest = escape_sql_path(&dest_path);
        let export_res = conn.execute_batch(&format!(
            "ATTACH DATABASE '{escaped_dest}' AS plaintext KEY '';
             SELECT sqlcipher_export('plaintext');
             DETACH DATABASE plaintext;"
        ));
        if let Err(err) = export_res {
            let _ = conn.execute_batch("DETACH DATABASE plaintext;");
            let _ = fs::remove_file(&dest_path);
            return Err(err.into());
        }

        Ok(true)
    })
    .await
}

#[tauri::command]
pub async fn import_database(
    app: tauri::AppHandle,
    db: tauri::State<'_, DbManager>,
    settings: tauri::State<'_, SettingsService>,
) -> AppResult<bool> {
    let lang = settings.get_settings_sync().language;
    let title = if lang == "ar" {
        "استيراد نسخة احتياطية"
    } else {
        "Import Backup"
    };

    let (tx, rx) = tokio::sync::oneshot::channel();
    app.dialog()
        .file()
        .set_title(title)
        .add_filter("SQLite Database", &["db", "sqlite"])
        .pick_file(move |file_path| {
            let _ = tx.send(file_path);
        });

    let Some(source) = rx
        .await
        .map_err(|_| AppError::Validation("Dialog closed".to_string()))?
    else {
        return Ok(false);
    };

    let src_path: PathBuf = source
        .into_path()
        .map_err(|e| AppError::Validation(format!("Invalid source path: {e}")))?;

    let encryption_key = db.encryption_key().to_string();

    db.with_conn(move |conn| {
        // Detect whether the backup file is plaintext or encrypted with the current key
        let src_key_clause = {
            let check = Connection::open(&src_path)?;
            if check
                .pragma_query_value(None, "schema_version", |row| row.get::<_, i64>(0))
                .is_ok()
            {
                "''".to_string()
            } else {
                check.pragma_update(None, "key", format!("x'{encryption_key}'"))?;
                // Verify the key works before touching the live database
                check.pragma_query_value(None, "schema_version", |row| row.get::<_, i64>(0))?;
                format!("\"x'{encryption_key}'\"")
            }
        };

        // Drop existing objects in `main` so sqlcipher_export can cleanly populate it
        conn.execute_batch(
            "PRAGMA foreign_keys = OFF;
             DROP VIEW IF EXISTS view_items_sales;
             DROP VIEW IF EXISTS view_sales;
             DROP VIEW IF EXISTS view_records;
             DROP TABLE IF EXISTS item_notes;
             DROP TABLE IF EXISTS purchases;
             DROP TABLE IF EXISTS collection;
             DROP TABLE IF EXISTS bills;
             DROP TABLE IF EXISTS items;
             DROP TABLE IF EXISTS companys;
             DROP TABLE IF EXISTS contracts;
             DROP TABLE IF EXISTS stores;",
        )?;

        let escaped_src = escape_sql_path(&src_path);
        let import_res = conn.execute_batch(&format!(
            "ATTACH DATABASE '{escaped_src}' AS import_src KEY {src_key_clause};
             SELECT sqlcipher_export('main', 'import_src');
             DETACH DATABASE import_src;
             PRAGMA foreign_keys = ON;"
        ));

        if let Err(err) = import_res {
            let _ = conn.execute_batch("DETACH DATABASE import_src; PRAGMA foreign_keys = ON;");
            return Err(err.into());
        }

        Ok(true)
    })
    .await?;

    db.ensure_schema()?;
    Ok(true)
}

#[tauri::command]
pub async fn get_database_size(db: tauri::State<'_, DbManager>) -> AppResult<String> {
    let path = db.db_path().to_path_buf();
    let wal_path = path.with_extension("db-wal");

    let main_bytes = tokio::fs::metadata(&path)
        .await
        .map(|m| m.len())
        .unwrap_or(0);
    let wal_bytes = tokio::fs::metadata(&wal_path)
        .await
        .map(|m| m.len())
        .unwrap_or(0);
    let bytes = main_bytes + wal_bytes;

    let formatted = if bytes < 1024 {
        format!("{bytes} B")
    } else if bytes < 1024 * 1024 {
        format!("{:.1} KB", bytes as f64 / 1024.0)
    } else {
        format!("{:.2} MB", bytes as f64 / (1024.0 * 1024.0))
    };

    Ok(formatted)
}

#[tauri::command]
pub async fn reset_data(db: tauri::State<'_, DbManager>) -> AppResult<String> {
    db.with_tx(|tx| {
        tx.execute_batch(
            "DELETE FROM item_notes;
             DELETE FROM purchases;
             DELETE FROM collection;
             DELETE FROM bills;
             DELETE FROM items;
             DELETE FROM companys;
             DELETE FROM contracts;
             DELETE FROM stores;
             DELETE FROM sqlite_sequence;",
        )?;
        Ok(())
    })
    .await?;

    // Reclaim freed pages outside the transaction (SQLite forbids VACUUM in a transaction)
    db.with_conn(|conn| {
        conn.execute_batch("PRAGMA wal_checkpoint(TRUNCATE); VACUUM;")?;
        Ok("Database reset successfully".to_string())
    })
    .await
}
