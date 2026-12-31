use chrono::Local;
use rusqlite::{params, Connection};
use serde::Deserialize;
use tauri::State;

use crate::error::{AppError, AppResult};
use crate::models::{Filter, Item, Paged, PurchaseDoc, PurchaseDocInput};
use crate::AppState;

fn round2(v: f64) -> f64 { (v * 100.0).round() / 100.0 }
fn now_str() -> String { Local::now().format("%Y-%m-%dT%H:%M:%S").to_string() }

fn row_to_purchase(row: &rusqlite::Row<'_>) -> rusqlite::Result<PurchaseDoc> {
    let items_json: String = row.get(5)?;
    let items: Vec<Item> = serde_json::from_str(&items_json).unwrap_or_default();
    Ok(PurchaseDoc {
        id: row.get(0)?, doc_date: row.get(1)?, supplier_code: row.get(2)?,
        purchase_no: row.get(3)?, purchase_note: row.get(4)?, items,
        items_total: row.get(6)?, discount: row.get(7)?, payable: row.get(8)?,
        paid: row.get(9)?, created_at: row.get(10)?, updated_at: row.get(11)?,
    })
}

fn fetch_purchase(conn: &Connection, id: i64) -> AppResult<PurchaseDoc> {
    let doc = conn.query_row(
        "SELECT id, doc_date, supplier_code, purchase_no, purchase_note, items_json,
                items_total, discount, payable, paid, created_at, updated_at
         FROM purchase_docs WHERE id = ?1",
        params![id], row_to_purchase,
    )?;
    Ok(doc)
}

#[tauri::command]
pub fn list_purchases(state: State<'_, AppState>, filter: Filter) -> AppResult<Paged<PurchaseDoc>> {
    let conn = state.db.lock().map_err(|e| AppError::Msg(e.to_string()))?;
    let page = filter.page.unwrap_or(1).max(1);
    let page_size = filter.page_size.unwrap_or(20).clamp(1, 200);
    let offset = (page - 1) as i64 * page_size as i64;
    let keyword = filter.keyword.unwrap_or_default().trim().to_string();
    let has_kw = !keyword.is_empty();
    let kw = format!("%{}%", keyword);
    let where_sql = if has_kw {
        "WHERE (supplier_code LIKE ?1 OR purchase_no LIKE ?1 OR purchase_note LIKE ?1 OR EXISTS (
            SELECT 1 FROM json_each(purchase_docs.items_json) je
            WHERE COALESCE(json_extract(je.value,'$.name'),'') LIKE ?1
               OR COALESCE(json_extract(je.value,'$.spec'),'') LIKE ?1
               OR COALESCE(json_extract(je.value,'$.remark'),'') LIKE ?1
        ))"
    } else { "" };
    let total: i64 = if has_kw {
        conn.query_row(&format!("SELECT COUNT(*) FROM purchase_docs {}", where_sql), params![kw], |r| r.get(0))?
    } else {
        conn.query_row("SELECT COUNT(*) FROM purchase_docs", [], |r| r.get(0))?
    };
    let sql = format!(
        "SELECT id, doc_date, supplier_code, purchase_no, purchase_note, items_json,
                items_total, discount, payable, paid, created_at, updated_at
         FROM purchase_docs {} ORDER BY doc_date DESC, id DESC LIMIT ?{} OFFSET ?{}",
        where_sql, if has_kw {2} else {1}, if has_kw {3} else {2}
    );
    let mut stmt = conn.prepare(&sql)?;
    let items: Vec<PurchaseDoc> = if has_kw {
        stmt.query_map(params![kw, page_size as i64, offset], row_to_purchase)?.collect::<rusqlite::Result<Vec<_>>>()?
    } else {
        stmt.query_map(params![page_size as i64, offset], row_to_purchase)?.collect::<rusqlite::Result<Vec<_>>>()?
    };
    Ok(Paged { items, total, page, page_size })
}

#[tauri::command]
pub fn get_purchase(state: State<'_, AppState>, id: i64) -> AppResult<PurchaseDoc> {
    let conn = state.db.lock().map_err(|e| AppError::Msg(e.to_string()))?;
    fetch_purchase(&conn, id)
}

#[tauri::command]
pub fn save_purchase(state: State<'_, AppState>, input: PurchaseDocInput) -> AppResult<PurchaseDoc> {
    let supplier = input.supplier_code.trim().to_string();
    if supplier.is_empty() { return Err(AppError::Msg("供应商代号必填".into())); }
    let purchase_no = input.purchase_no.trim().to_string();
    let conn = state.db.lock().map_err(|e| AppError::Msg(e.to_string()))?;
    if !purchase_no.is_empty() {
        let exclude_id = input.id.unwrap_or(0);
        let dup: i64 = conn.query_row(
            "SELECT COUNT(*) FROM purchase_docs WHERE purchase_no = ?1 AND id != ?2",
            params![purchase_no, exclude_id], |r| r.get(0),
        )?;
        if dup > 0 { return Err(AppError::Msg("进货单号已存在".into())); }
    }
    let doc_date = if input.doc_date.trim().is_empty() {
        Local::now().format("%Y-%m-%d").to_string()
    } else { input.doc_date.trim().to_string() };
    let items: Vec<Item> = input.items.into_iter().map(|mut it| {
        it.amount = round2(it.amount); it.qty = round2(it.qty); it.price = round2(it.price); it
    }).collect();
    let items_total = round2(items.iter().map(|i| i.amount).sum::<f64>());
    let discount = round2(input.discount);
    let payable = round2(items_total - discount);
    let paid = if input.paid.trim().is_empty() { "否".to_string() } else { input.paid.trim().to_string() };
    let items_json = serde_json::to_string(&items)?;
    let now = now_str();
    if let Some(id) = input.id {
        let changed = conn.execute(
            "UPDATE purchase_docs SET doc_date=?1, supplier_code=?2, purchase_no=?3, purchase_note=?4,
                items_json=?5, items_total=?6, discount=?7, payable=?8, paid=?9, updated_at=?10 WHERE id=?11",
            params![doc_date, supplier, purchase_no, input.purchase_note, items_json, items_total, discount, payable, paid, now, id],
        )?;
        if changed == 0 { return Err(AppError::Msg("进货单不存在".into())); }
        fetch_purchase(&conn, id)
    } else {
        conn.execute(
            "INSERT INTO purchase_docs (doc_date, supplier_code, purchase_no, purchase_note,
                items_json, items_total, discount, payable, paid, created_at, updated_at)
             VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?10)",
            params![doc_date, supplier, purchase_no, input.purchase_note, items_json, items_total, discount, payable, paid, now],
        )?;
        let id = conn.last_insert_rowid();
        fetch_purchase(&conn, id)
    }
}

#[tauri::command]
pub fn delete_purchase(state: State<'_, AppState>, id: i64) -> AppResult<()> {
    let conn = state.db.lock().map_err(|e| AppError::Msg(e.to_string()))?;
    conn.execute("DELETE FROM purchase_docs WHERE id = ?1", params![id])?;
    Ok(())
}

#[derive(Debug, Deserialize)]
pub struct PurchaseBatchInput {
    pub ids: Vec<i64>,
    pub paid: String,
}

#[tauri::command]
pub fn batch_update_purchases(state: State<'_, AppState>, input: PurchaseBatchInput) -> AppResult<usize> {
    if input.ids.is_empty() { return Ok(0); }
    let conn = state.db.lock().map_err(|e| AppError::Msg(e.to_string()))?;
    let now = now_str();
    let tx = conn.unchecked_transaction()?;
    let mut updated = 0usize;
    for id in input.ids {
        updated += tx.execute(
            "UPDATE purchase_docs SET paid=?1, updated_at=?2 WHERE id=?3",
            params![input.paid, now, id],
        )?;
    }
    tx.commit()?;
    Ok(updated)
}
