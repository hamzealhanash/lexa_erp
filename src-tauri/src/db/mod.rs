pub mod repositories;

use crate::error::{AppError, AppResult};
use r2d2::{CustomizeConnection, Pool, PooledConnection};
use r2d2_sqlite::SqliteConnectionManager;
use rand::RngCore;
use rusqlite::Connection;
use std::fs;
use std::path::{Path, PathBuf};

const KEYRING_SERVICE: &str = "com.lexa.erp";
const KEYRING_ACCOUNT: &str = "db-encryption-key";
const KEY_FILE_NAME: &str = ".lexa_db_key.hex";
const DB_FILE_NAME: &str = "modular_DataBase.db";
const CURRENT_SCHEMA_VERSION: i32 = 1;

#[derive(Debug)]
struct CipherConnectionCustomizer {
    encryption_key: String,
}

impl CustomizeConnection<Connection, rusqlite::Error> for CipherConnectionCustomizer {
    fn on_acquire(&self, conn: &mut Connection) -> Result<(), rusqlite::Error> {
        conn.pragma_update(None, "key", format!("x'{}'", self.encryption_key))?;
        conn.pragma_update(None, "foreign_keys", "ON")?;
        conn.pragma_update(None, "journal_mode", "WAL")?;
        conn.pragma_update(None, "synchronous", "NORMAL")?;
        conn.pragma_update(None, "temp_store", "MEMORY")?;
        conn.pragma_update(None, "cache_size", -16000)?;
        conn.pragma_update(None, "busy_timeout", 5000)?;
        Ok(())
    }
}

#[derive(Clone)]
pub struct DbManager {
    pool: Pool<SqliteConnectionManager>,
    db_path: PathBuf,
    encryption_key: String,
}

impl DbManager {
    /// Initializes the encrypted SQLite connection pool and runs versioned migrations.
    pub fn init(app_data_dir: &Path, is_dev: bool) -> AppResult<Self> {
        fs::create_dir_all(app_data_dir)?;

        let db_path = if is_dev {
            let local = PathBuf::from(DB_FILE_NAME);
            if local.exists() {
                local
            } else {
                app_data_dir.join(DB_FILE_NAME)
            }
        } else {
            app_data_dir.join(DB_FILE_NAME)
        };

        if let Some(parent) = db_path.parent() {
            if !parent.as_os_str().is_empty() {
                fs::create_dir_all(parent)?;
            }
        }

        let encryption_key = get_or_create_encryption_key(app_data_dir)?;

        if db_path.exists() {
            migrate_unencrypted_if_needed(&db_path, &encryption_key)?;
        }

        let manager = SqliteConnectionManager::file(&db_path);
        let pool = Pool::builder()
            .max_size(8)
            .connection_customizer(Box::new(CipherConnectionCustomizer {
                encryption_key: encryption_key.clone(),
            }))
            .build(manager)?;

        let db = Self {
            pool,
            db_path,
            encryption_key,
        };

        db.run_migrations()?;
        Ok(db)
    }

    pub fn db_path(&self) -> &Path {
        &self.db_path
    }

    pub fn encryption_key(&self) -> &str {
        &self.encryption_key
    }

    /// Runs a blocking database closure on Tokio's blocking thread pool.
    pub async fn with_conn<F, T>(&self, f: F) -> AppResult<T>
    where
        F: FnOnce(&mut PooledConnection<SqliteConnectionManager>) -> AppResult<T> + Send + 'static,
        T: Send + 'static,
    {
        let pool = self.pool.clone();
        tokio::task::spawn_blocking(move || {
            let mut conn = pool.get()?;
            f(&mut conn)
        })
        .await?
    }

    /// Runs a blocking closure inside an atomic SQLite transaction.
    pub async fn with_tx<F, T>(&self, f: F) -> AppResult<T>
    where
        F: FnOnce(&rusqlite::Transaction<'_>) -> AppResult<T> + Send + 'static,
        T: Send + 'static,
    {
        self.with_conn(move |conn| {
            let tx = conn.transaction()?;
            let result = f(&tx)?;
            tx.commit()?;
            Ok(result)
        })
        .await
    }

    fn run_migrations(&self) -> AppResult<()> {
        let mut conn = self.pool.get()?;
        let version: i32 = conn.pragma_query_value(None, "user_version", |row| row.get(0))?;

        if version >= CURRENT_SCHEMA_VERSION {
            return Ok(());
        }

        let tx = conn.transaction()?;
        tx.execute_batch(SCHEMA_V1)?;
        tx.pragma_update(None, "user_version", CURRENT_SCHEMA_VERSION)?;
        tx.commit()?;

        Ok(())
    }

    /// Re-initializes schema after a reset or import.
    pub fn ensure_schema(&self) -> AppResult<()> {
        let conn = self.pool.get()?;
        conn.execute_batch(SCHEMA_V1)?;
        conn.pragma_update(None, "user_version", CURRENT_SCHEMA_VERSION)?;
        Ok(())
    }
}

fn generate_hex_key() -> String {
    let mut bytes = [0u8; 32];
    rand::thread_rng().fill_bytes(&mut bytes);
    hex::encode(bytes)
}

/// Retrieves the 64-char hex encryption key from the OS keychain,
/// falling back to a restricted-permission key file if the keychain is unavailable.
fn get_or_create_encryption_key(app_data_dir: &Path) -> AppResult<String> {
    if let Ok(entry) = keyring::Entry::new(KEYRING_SERVICE, KEYRING_ACCOUNT) {
        match entry.get_password() {
            Ok(existing) if existing.len() == 64 => return Ok(existing),
            Ok(_) => {}
            Err(keyring::Error::NoEntry) => {
                let new_key = generate_hex_key();
                if entry.set_password(&new_key).is_ok() {
                    return Ok(new_key);
                }
            }
            Err(_) => {}
        }
    }

    // Fallback for environments without an active OS keyring daemon (e.g. headless Linux)
    let key_path = app_data_dir.join(KEY_FILE_NAME);
    if key_path.exists() {
        let key = fs::read_to_string(&key_path)?.trim().to_string();
        if key.len() != 64 {
            return Err(AppError::KeyManager(
                "Stored encryption key has invalid length".to_string(),
            ));
        }
        return Ok(key);
    }

    let new_key = generate_hex_key();
    fs::write(&key_path, &new_key)?;
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        fs::set_permissions(&key_path, fs::Permissions::from_mode(0o600))?;
    }
    Ok(new_key)
}

/// Detects an unencrypted SQLite database and migrates it in-place to SQLCipher.
fn migrate_unencrypted_if_needed(db_path: &Path, encryption_key: &str) -> AppResult<()> {
    let is_unencrypted = {
        let check = Connection::open(db_path)?;
        check
            .pragma_query_value(None, "schema_version", |row| row.get::<_, i64>(0))
            .is_ok()
    };

    if !is_unencrypted {
        return Ok(());
    }

    let temp_path = db_path.with_extension("db.tmp");
    if temp_path.exists() {
        fs::remove_file(&temp_path)?;
    }
    fs::rename(db_path, &temp_path)?;

    let export_result = (|| -> AppResult<()> {
        let encrypted = Connection::open(db_path)?;
        encrypted.pragma_update(None, "key", format!("x'{}'", encryption_key))?;
        let escaped_temp = temp_path.to_string_lossy().replace('\'', "''");
        encrypted.execute_batch(&format!(
            "ATTACH DATABASE '{escaped_temp}' AS plaintext KEY '';
             SELECT sqlcipher_export('main', 'plaintext');
             DETACH DATABASE plaintext;"
        ))?;
        Ok(())
    })();

    if let Err(err) = export_result {
        let _ = fs::remove_file(db_path);
        let _ = fs::rename(&temp_path, db_path);
        return Err(err);
    }

    fs::remove_file(&temp_path)?;
    Ok(())
}

const SCHEMA_V1: &str = r#"
CREATE TABLE IF NOT EXISTS contracts (
    contract_id INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    contract_name TEXT,
    percentage INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS stores (
    store_id INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    store_name TEXT NOT NULL,
    location TEXT
);

CREATE TABLE IF NOT EXISTS bills (
    bill_id INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    issue_date TEXT NOT NULL,
    location TEXT,
    total_bill INTEGER NOT NULL DEFAULT 0,
    total_quantity INTEGER NOT NULL DEFAULT 0,
    store_id INTEGER NOT NULL,
    seller TEXT,
    FOREIGN KEY (store_id) REFERENCES stores(store_id) ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE IF NOT EXISTS collection (
    payment_id INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    payment_date TEXT NOT NULL,
    bill_id INTEGER NOT NULL,
    store_id INTEGER NOT NULL,
    amount_total INTEGER NOT NULL,
    amount_received INTEGER NOT NULL DEFAULT 0,
    amount_remaining INTEGER GENERATED ALWAYS AS (amount_total - amount_received) VIRTUAL,
    delivery_status TEXT NOT NULL,
    collection_status TEXT NOT NULL,
    FOREIGN KEY (store_id) REFERENCES stores(store_id) ON DELETE CASCADE ON UPDATE CASCADE,
    FOREIGN KEY (bill_id) REFERENCES bills(bill_id) ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE IF NOT EXISTS companys (
    company_id INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    company_name TEXT,
    contract_id INTEGER NOT NULL,
    extra_services TEXT,
    CONSTRAINT company_contracts_FK FOREIGN KEY (contract_id) REFERENCES contracts(contract_id)
);

CREATE TABLE IF NOT EXISTS items (
    item_id TEXT NOT NULL PRIMARY KEY,
    item_name TEXT NOT NULL,
    price INTEGER DEFAULT (0),
    company_id INTEGER NOT NULL,
    CONSTRAINT items_companys_FK FOREIGN KEY (company_id) REFERENCES companys(company_id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS purchases (
    purchase_id INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    bill_id INTEGER NOT NULL,
    item_id TEXT NOT NULL,
    quantity INTEGER NOT NULL,
    price INTEGER,
    total_price INTEGER,
    FOREIGN KEY (item_id) REFERENCES items(item_id),
    FOREIGN KEY (bill_id) REFERENCES bills(bill_id) ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE IF NOT EXISTS item_notes (
    item_id TEXT NOT NULL,
    start_date TEXT NOT NULL,
    end_date TEXT NOT NULL,
    content TEXT,
    PRIMARY KEY (item_id, start_date, end_date),
    FOREIGN KEY (item_id) REFERENCES items(item_id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_bills_store_id ON bills(store_id);
CREATE INDEX IF NOT EXISTS idx_bills_issue_date ON bills(issue_date);
CREATE INDEX IF NOT EXISTS idx_collection_bill_id ON collection(bill_id);
CREATE INDEX IF NOT EXISTS idx_purchases_bill_id ON purchases(bill_id);
CREATE INDEX IF NOT EXISTS idx_purchases_item_id ON purchases(item_id);
CREATE INDEX IF NOT EXISTS idx_items_company_id ON items(company_id);

CREATE VIEW IF NOT EXISTS view_records AS
SELECT
    b.bill_id,
    b.total_quantity AS quantity,
    b.issue_date,
    s.store_name,
    b.total_bill,
    c.delivery_status,
    c.collection_status
FROM bills b
JOIN stores s ON b.store_id = s.store_id
LEFT JOIN collection c ON b.bill_id = c.bill_id;

CREATE VIEW IF NOT EXISTS view_sales AS
SELECT
    i.item_id,
    i.item_name AS item,
    p.quantity,
    p.price,
    p.total_price,
    b.bill_id,
    comp.company_id,
    comp.company_name,
    b.issue_date
FROM purchases p
JOIN items i ON p.item_id = i.item_id
JOIN bills b ON p.bill_id = b.bill_id
JOIN companys comp ON i.company_id = comp.company_id;

CREATE VIEW IF NOT EXISTS view_items_sales AS
SELECT
    i.item_id,
    i.item_name AS item,
    SUM(p.quantity) AS total_quantity,
    COALESCE(MAX(p.price), 0) AS price,
    SUM(p.total_price) AS total_revenue,
    b.issue_date,
    MAX(n.content) AS note
FROM items i
JOIN purchases p ON i.item_id = p.item_id
JOIN bills b ON p.bill_id = b.bill_id
LEFT JOIN item_notes n ON (i.item_id = n.item_id AND b.issue_date BETWEEN n.start_date AND n.end_date)
GROUP BY i.item_id, b.issue_date;
"#;
