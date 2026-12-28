use crate::db::DbManager;
use crate::error::{AppError, AppResult};
use crate::models::{
    Bill, Collection, CollectionInput, Company, Contract, Item, Purchase, ViewCompanySale,
    ViewItemSale, ViewRecord,
};
use rusqlite::{params, OptionalExtension};

// ─── Items & Records ────────────────────────────────────────────────────────

#[tauri::command]
pub async fn get_all_items(db: tauri::State<'_, DbManager>) -> AppResult<Vec<Item>> {
    db.with_conn(|conn| {
        let mut stmt = conn.prepare_cached(
            "SELECT i.item_id, i.item_name, i.price, i.company_id, c.company_name
             FROM items i
             LEFT JOIN companys c ON i.company_id = c.company_id",
        )?;
        let rows = stmt
            .query_map([], |row| {
                Ok(Item {
                    item_id: row.get(0)?,
                    item_name: row.get(1)?,
                    price: row.get(2)?,
                    company_id: row.get(3)?,
                    company_name: row.get(4)?,
                    quantity: None,
                    total_price: None,
                    seller: None,
                })
            })?
            .collect::<Result<Vec<_>, _>>()?;
        Ok(rows)
    })
    .await
}

#[tauri::command]
pub async fn create_item(db: tauri::State<'_, DbManager>, item: Item) -> AppResult<String> {
    let item_id = item
        .item_id
        .clone()
        .filter(|id| !id.trim().is_empty())
        .ok_or_else(|| AppError::Validation("item_id is required".to_string()))?;
    let company_id = item
        .company_id
        .ok_or_else(|| AppError::Validation("company_id is required".to_string()))?;

    let item_id_ret = item_id.clone();
    db.with_conn(move |conn| {
        conn.execute(
            "INSERT INTO items (item_id, item_name, price, company_id) VALUES (?1, ?2, ?3, ?4)",
            params![item_id, item.item_name, item.price, company_id],
        )?;
        Ok(item_id_ret)
    })
    .await
}

#[tauri::command]
pub async fn delete_item(db: tauri::State<'_, DbManager>, id: String) -> AppResult<bool> {
    db.with_conn(move |conn| {
        let changes = conn.execute("DELETE FROM items WHERE item_id = ?1", params![id])?;
        Ok(changes > 0)
    })
    .await
}

#[tauri::command]
pub async fn get_records(db: tauri::State<'_, DbManager>) -> AppResult<Vec<ViewRecord>> {
    db.with_conn(|conn| {
        let mut stmt = conn.prepare_cached(
            "SELECT bill_id, quantity, issue_date, store_name, total_bill, delivery_status, collection_status
             FROM view_records
             ORDER BY issue_date DESC",
        )?;
        let rows = stmt
            .query_map([], |row| {
                Ok(ViewRecord {
                    bill_id: row.get(0)?,
                    quantity: row.get(1)?,
                    issue_date: row.get(2)?,
                    store_name: row.get(3)?,
                    total_bill: row.get(4)?,
                    delivery_status: row.get(5)?,
                    collection_status: row.get(6)?,
                })
            })?
            .collect::<Result<Vec<_>, _>>()?;
        Ok(rows)
    })
    .await
}

#[tauri::command]
pub async fn get_company_sales(
    db: tauri::State<'_, DbManager>,
    date_filter_type: String,
) -> AppResult<Vec<ViewCompanySale>> {
    let period_format = match date_filter_type.as_str() {
        "daily" => "%Y/%m/%d",
        "weekly" => "%Y/W%W",
        "monthly" => "%Y/%m",
        _ => {
            return Err(AppError::Validation(format!(
                "Invalid dateFilterType: {date_filter_type}"
            )))
        }
    };

    db.with_conn(move |conn| {
        let mut stmt = conn.prepare_cached(
            "SELECT
                strftime(?1, issue_date) AS period,
                item_id,
                item,
                company_id,
                COALESCE(company_name, '') AS company_name,
                COALESCE(MAX(price), 0) AS price,
                SUM(quantity) AS quantity,
                SUM(total_price) AS total_price,
                GROUP_CONCAT(DISTINCT bill_id) AS bills
             FROM view_sales
             GROUP BY period, item_id, item, company_id, company_name
             ORDER BY period DESC, company_name ASC, item ASC",
        )?;
        let rows = stmt
            .query_map(params![period_format], |row| {
                Ok(ViewCompanySale {
                    period: row.get(0)?,
                    item_id: row.get(1)?,
                    item: row.get(2)?,
                    company_id: row.get(3)?,
                    company_name: row.get(4)?,
                    price: row.get(5)?,
                    quantity: row.get(6)?,
                    total_price: row.get(7)?,
                    bills: row.get(8)?,
                })
            })?
            .collect::<Result<Vec<_>, _>>()?;
        Ok(rows)
    })
    .await
}

#[tauri::command]
pub async fn get_item_sales(
    db: tauri::State<'_, DbManager>,
    start_date: String,
    end_date: String,
) -> AppResult<Vec<ViewItemSale>> {
    db.with_conn(move |conn| {
        let mut stmt = conn.prepare_cached(
            "SELECT item_id, item, total_quantity, price, total_revenue, issue_date, note
             FROM view_items_sales
             WHERE issue_date BETWEEN ?1 AND ?2",
        )?;
        let rows = stmt
            .query_map(params![start_date, end_date], |row| {
                Ok(ViewItemSale {
                    item_id: row.get(0)?,
                    item: row.get(1)?,
                    total_quantity: row.get(2)?,
                    price: row.get(3)?,
                    total_revenue: row.get(4)?,
                    issue_date: row.get(5)?,
                    note: row.get(6)?,
                })
            })?
            .collect::<Result<Vec<_>, _>>()?;
        Ok(rows)
    })
    .await
}

// ─── Bills & Purchases ──────────────────────────────────────────────────────

fn resolve_or_create_store(
    tx: &rusqlite::Transaction<'_>,
    store_id: Option<i64>,
    store_name: Option<&str>,
) -> AppResult<i64> {
    if let Some(id) = store_id.filter(|&id| id > 0) {
        return Ok(id);
    }

    if let Some(name) = store_name.map(str::trim).filter(|s| !s.is_empty()) {
        if let Some(existing_id) = tx
            .query_row(
                "SELECT store_id FROM stores WHERE store_name = ?1",
                params![name],
                |row| row.get::<_, i64>(0),
            )
            .optional()?
        {
            return Ok(existing_id);
        }

        tx.execute("INSERT INTO stores (store_name) VALUES (?1)", params![name])?;
        return Ok(tx.last_insert_rowid());
    }

    if let Some(default_id) = tx
        .query_row("SELECT store_id FROM stores LIMIT 1", [], |row| row.get::<_, i64>(0))
        .optional()?
    {
        return Ok(default_id);
    }

    tx.execute("INSERT INTO stores (store_name) VALUES ('Default Store')", [])?;
    Ok(tx.last_insert_rowid())
}

#[tauri::command]
pub async fn create_bill(db: tauri::State<'_, DbManager>, bill: Bill) -> AppResult<i64> {
    db.with_tx(move |tx| {
        let store_id = resolve_or_create_store(tx, bill.store_id, bill.store_name.as_deref())?;
        tx.execute(
            "INSERT INTO bills (issue_date, location, total_bill, total_quantity, store_id, seller)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
            params![
                bill.issue_date,
                bill.location,
                bill.total_bill,
                bill.total_quantity,
                store_id,
                bill.seller,
            ],
        )?;
        Ok(tx.last_insert_rowid())
    })
    .await
}

#[tauri::command]
pub async fn get_all_bills(db: tauri::State<'_, DbManager>) -> AppResult<Vec<Bill>> {
    db.with_conn(|conn| {
        let mut stmt = conn.prepare_cached(
            "SELECT b.bill_id, b.issue_date, b.location, b.total_bill, b.total_quantity, b.store_id, s.store_name, b.seller
             FROM bills b
             LEFT JOIN stores s ON b.store_id = s.store_id",
        )?;
        let rows = stmt
            .query_map([], |row| {
                Ok(Bill {
                    bill_id: row.get(0)?,
                    issue_date: row.get(1)?,
                    location: row.get(2)?,
                    total_bill: row.get(3)?,
                    total_quantity: row.get(4)?,
                    store_id: row.get(5)?,
                    store_name: row.get(6)?,
                    seller: row.get(7)?,
                })
            })?
            .collect::<Result<Vec<_>, _>>()?;
        Ok(rows)
    })
    .await
}

#[tauri::command]
pub async fn get_all_unpaid_bills(db: tauri::State<'_, DbManager>) -> AppResult<Vec<Bill>> {
    db.with_conn(|conn| {
        let mut stmt = conn.prepare_cached(
            "SELECT b.bill_id, b.issue_date, b.location, b.total_bill, b.total_quantity, b.store_id, s.store_name, b.seller
             FROM bills b
             LEFT JOIN stores s ON b.store_id = s.store_id
             WHERE b.bill_id IN (
                 SELECT bill_id FROM collection
                 WHERE delivery_status = 'pending'
                    OR collection_status IN ('pending', 'due')
             )",
        )?;
        let rows = stmt
            .query_map([], |row| {
                Ok(Bill {
                    bill_id: row.get(0)?,
                    issue_date: row.get(1)?,
                    location: row.get(2)?,
                    total_bill: row.get(3)?,
                    total_quantity: row.get(4)?,
                    store_id: row.get(5)?,
                    store_name: row.get(6)?,
                    seller: row.get(7)?,
                })
            })?
            .collect::<Result<Vec<_>, _>>()?;
        Ok(rows)
    })
    .await
}

#[tauri::command]
pub async fn create_purchases(
    db: tauri::State<'_, DbManager>,
    purchases: Vec<Purchase>,
) -> AppResult<()> {
    db.with_tx(move |tx| {
        let mut stmt = tx.prepare_cached(
            "INSERT INTO purchases (bill_id, item_id, quantity, price, total_price)
             VALUES (?1, ?2, ?3, ?4, ?5)",
        )?;
        for p in purchases {
            stmt.execute(params![p.bill_id, p.item_id, p.quantity, p.price, p.total_price])?;
        }
        Ok(())
    })
    .await
}

#[tauri::command]
pub async fn get_purchases_by_bill_id(
    db: tauri::State<'_, DbManager>,
    id: i64,
) -> AppResult<Vec<Purchase>> {
    db.with_conn(move |conn| {
        let mut stmt = conn.prepare_cached(
            "SELECT p.purchase_id, p.bill_id, p.item_id, i.item_name, p.quantity, p.price, p.total_price
             FROM purchases p
             LEFT JOIN items i ON p.item_id = i.item_id
             WHERE p.bill_id = ?1",
        )?;
        let rows = stmt
            .query_map(params![id], |row| {
                Ok(Purchase {
                    purchase_id: row.get(0)?,
                    bill_id: row.get(1)?,
                    item_id: row.get(2)?,
                    item_name: row.get(3)?,
                    quantity: row.get(4)?,
                    price: row.get(5)?,
                    total_price: row.get(6)?,
                })
            })?
            .collect::<Result<Vec<_>, _>>()?;
        Ok(rows)
    })
    .await
}

// ─── Collections ────────────────────────────────────────────────────────────

#[tauri::command]
pub async fn add_collection(
    db: tauri::State<'_, DbManager>,
    collection: CollectionInput,
) -> AppResult<i64> {
    db.with_tx(move |tx| {
        let store_id = match collection.store_id.filter(|&id| id > 0) {
            Some(id) => id,
            None => tx
                .query_row(
                    "SELECT store_id FROM bills WHERE bill_id = ?1",
                    params![collection.bill_id],
                    |row| row.get::<_, i64>(0),
                )
                .optional()?
                .ok_or_else(|| {
                    AppError::NotFound(format!("Bill {} not found", collection.bill_id))
                })?,
        };

        tx.execute(
            "INSERT INTO collection (payment_date, bill_id, store_id, amount_total, amount_received, delivery_status, collection_status)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
            params![
                collection.payment_date,
                collection.bill_id,
                store_id,
                collection.amount_total,
                collection.amount_received,
                collection.delivery_status,
                collection.collection_status,
            ],
        )?;
        Ok(tx.last_insert_rowid())
    })
    .await
}

#[tauri::command]
pub async fn get_all_collections(db: tauri::State<'_, DbManager>) -> AppResult<Vec<Collection>> {
    db.with_conn(|conn| {
        let mut stmt = conn.prepare_cached(
            "SELECT payment_id, payment_date, bill_id, store_id, amount_total, amount_received, amount_remaining, collection_status, delivery_status
             FROM collection",
        )?;
        let rows = stmt
            .query_map([], |row| {
                Ok(Collection {
                    payment_id: row.get(0)?,
                    payment_date: row.get(1)?,
                    bill_id: row.get(2)?,
                    store_id: row.get(3)?,
                    amount_total: row.get(4)?,
                    amount_received: row.get(5)?,
                    amount_remaining: row.get(6)?,
                    collection_status: row.get(7)?,
                    delivery_status: row.get(8)?,
                })
            })?
            .collect::<Result<Vec<_>, _>>()?;
        Ok(rows)
    })
    .await
}

// ─── Companies & Contracts ──────────────────────────────────────────────────

#[tauri::command]
pub async fn create_company(db: tauri::State<'_, DbManager>, company: Company) -> AppResult<i64> {
    db.with_conn(move |conn| {
        conn.execute(
            "INSERT INTO companys (company_name, contract_id, extra_services) VALUES (?1, ?2, ?3)",
            params![company.company_name, company.contract_id, company.extra_services],
        )?;
        Ok(conn.last_insert_rowid())
    })
    .await
}

#[tauri::command]
pub async fn get_all_companies(db: tauri::State<'_, DbManager>) -> AppResult<Vec<Company>> {
    db.with_conn(|conn| {
        let mut stmt =
            conn.prepare_cached("SELECT company_id, company_name, contract_id, extra_services FROM companys")?;
        let rows = stmt
            .query_map([], |row| {
                Ok(Company {
                    company_id: row.get(0)?,
                    company_name: row.get(1)?,
                    contract_id: row.get(2)?,
                    extra_services: row.get(3)?,
                })
            })?
            .collect::<Result<Vec<_>, _>>()?;
        Ok(rows)
    })
    .await
}

#[tauri::command]
pub async fn delete_company(db: tauri::State<'_, DbManager>, id: i64) -> AppResult<bool> {
    db.with_conn(move |conn| {
        let changes = conn.execute("DELETE FROM companys WHERE company_id = ?1", params![id])?;
        Ok(changes > 0)
    })
    .await
}

#[tauri::command]
pub async fn get_all_contracts(db: tauri::State<'_, DbManager>) -> AppResult<Vec<Contract>> {
    db.with_conn(|conn| {
        let mut stmt = conn.prepare_cached("SELECT contract_id, contract_name, percentage FROM contracts")?;
        let rows = stmt
            .query_map([], |row| {
                Ok(Contract {
                    contract_id: row.get(0)?,
                    contract_name: row.get(1)?,
                    percentage: row.get(2)?,
                })
            })?
            .collect::<Result<Vec<_>, _>>()?;
        Ok(rows)
    })
    .await
}

#[tauri::command]
pub async fn create_contract(
    db: tauri::State<'_, DbManager>,
    contract: Contract,
) -> AppResult<i64> {
    db.with_conn(move |conn| {
        conn.execute(
            "INSERT INTO contracts (contract_name, percentage) VALUES (?1, ?2)",
            params![contract.contract_name, contract.percentage],
        )?;
        Ok(conn.last_insert_rowid())
    })
    .await
}
