use chrono::Local;
use rusqlite::{params, Connection};
use serde::Deserialize;
use tauri::State;

use crate::error::{AppError, AppResult};
use crate::models::{Filter, InvoiceInput, InvoiceRec, Paged};
use crate::AppState;

fn round2(v: f64) -> f64 { (v * 100.0).round() / 100.0 }
fn now_str() -> String { Local::now().format("%Y-%m-%dT%H:%M:%S").to_string() }

fn row_to_invoice(row: &rusqlite::Row<'_>) -> rusqlite::Result<InvoiceRec> {
    Ok(InvoiceRec {
        id: row.get(0)?, rec_date: row.get(1)?, invoice_no: row.get(2)?,
        direction: row.get(3)?, customer_code: row.get(4)?, amount: row.get(5)?,
        input_issued: row.get(6)?, banked: row.get(7)?, remark: row.get(8)?,
        created_at: row.get(9)?, updated_at: row.get(10)?,
    })
}

fn fetch_invoice(conn: &Connection, id: i64) -> AppResult<InvoiceRec> {
    let rec = conn.query_row(
        "SELECT id, rec_date, invoice_no, direction, customer_code, amount,
                input_issued, banked, remark, created_at, updated_at
         FROM invoice_recs WHERE id = ?1",
        params![id], row_to_invoice,
    )?;
    Ok(rec)
}

#[tauri::command]
pub fn list_invoices(state: State<'_, AppState>, filter: Filter) -> AppResult<Paged<InvoiceRec>> {
    let conn = state.db.lock().map_err(|e| AppError::Msg(e.to_string()))?;
    let page = filter.page.unwrap_or(1).max(1);
    let page_size = filter.page_size.unwrap_or(20).clamp(1, 200);
    let offset = (page - 1) as i64 * page_size as i64;
    let keyword = filter.keyword.unwrap_or_default().trim().to_string();
    let has_kw = !keyword.is_empty();
    let kw = format!("%{}%", keyword);
    let where_sql = if has_kw {
        "WHERE (invoice_no LIKE ?1 OR customer_code LIKE ?1 OR remark LIKE ?1 OR direction LIKE ?1)"
    } else { "" };
    let total: i64 = if has_kw {
        conn.query_row(&format!("SELECT COUNT(*) FROM invoice_recs {}", where_sql), params![kw], |r| r.get(0))?
    } else {
        conn.query_row("SELECT COUNT(*) FROM invoice_recs", [], |r| r.get(0))?
    };
    let sql = format!(
        "SELECT id, rec_date, invoice_no, direction, customer_code, amount,
                input_issued, banked, remark, created_at, updated_at
         FROM invoice_recs {} ORDER BY rec_date DESC, id DESC LIMIT ?{} OFFSET ?{}",
        where_sql, if has_kw {2} else {1}, if has_kw {3} else {2}
    );
    let mut stmt = conn.prepare(&sql)?;
    let items: Vec<InvoiceRec> = if has_kw {
        stmt.query_map(params![kw, page_size as i64, offset], row_to_invoice)?.collect::<rusqlite::Result<Vec<_>>>()?
    } else {
        stmt.query_map(params![page_size as i64, offset], row_to_invoice)?.collect::<rusqlite::Result<Vec<_>>>()?
    };
    Ok(Paged { items, total, page, page_size })
}

#[tauri::command]
pub fn get_invoice(state: State<'_, AppState>, id: i64) -> AppResult<InvoiceRec> {
    let conn = state.db.lock().map_err(|e| AppError::Msg(e.to_string()))?;
    fetch_invoice(&conn, id)
}

#[tauri::command]
pub fn save_invoice(state: State<'_, AppState>, input: InvoiceInput) -> AppResult<InvoiceRec> {
    let conn = state.db.lock().map_err(|e| AppError::Msg(e.to_string()))?;
    let rec_date = if input.rec_date.trim().is_empty() {
        Local::now().format("%Y-%m-%d").to_string()
    } else { input.rec_date.trim().to_string() };
    let invoice_no = input.invoice_no.trim().to_string();
    if !invoice_no.is_empty() {
        let exclude_id = input.id.unwrap_or(0);
        let dup: i64 = conn.query_row(
            "SELECT COUNT(*) FROM invoice_recs WHERE invoice_no = ?1 AND id != ?2",
            params![invoice_no, exclude_id], |r| r.get(0),
        )?;
        if dup > 0 { return Err(AppError::Msg("发票号已存在".into())); }
    }
    let direction = if input.direction.trim().is_empty() { "销项".to_string() } else { input.direction.trim().to_string() };
    let input_issued = if input.input_issued.trim().is_empty() { "不适用".to_string() } else { input.input_issued.trim().to_string() };
    let banked = if input.banked.trim().is_empty() { "未汇入".to_string() } else { input.banked.trim().to_string() };
    let amount = round2(input.amount);
    let now = now_str();
    if let Some(id) = input.id {
        let changed = conn.execute(
            "UPDATE invoice_recs SET rec_date=?1, invoice_no=?2, direction=?3, customer_code=?4,
                amount=?5, input_issued=?6, banked=?7, remark=?8, updated_at=?9 WHERE id=?10",
            params![rec_date, invoice_no, direction, input.customer_code.trim(), amount, input_issued, banked, input.remark.trim(), now, id],
        )?;
        if changed == 0 { return Err(AppError::Msg("记录不存在".into())); }
        fetch_invoice(&conn, id)
    } else {
        conn.execute(
            "INSERT INTO invoice_recs (rec_date, invoice_no, direction, customer_code, amount,
                input_issued, banked, remark, created_at, updated_at)
             VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?9)",
            params![rec_date, invoice_no, direction, input.customer_code.trim(), amount, input_issued, banked, input.remark.trim(), now],
        )?;
        let id = conn.last_insert_rowid();
        fetch_invoice(&conn, id)
    }
}

#[tauri::command]
pub fn delete_invoice(state: State<'_, AppState>, id: i64) -> AppResult<()> {
    let conn = state.db.lock().map_err(|e| AppError::Msg(e.to_string()))?;
    conn.execute("DELETE FROM invoice_recs WHERE id = ?1", params![id])?;
    Ok(())
}

#[derive(Debug, Deserialize)]
pub struct InvoiceBatchInput {
    pub ids: Vec<i64>,
    #[serde(default)]
    pub input_issued: Option<String>,
    #[serde(default)]
    pub banked: Option<String>,
}

#[tauri::command]
pub fn batch_update_invoices(state: State<'_, AppState>, input: InvoiceBatchInput) -> AppResult<usize> {
    if input.ids.is_empty() { return Ok(0); }
    let conn = state.db.lock().map_err(|e| AppError::Msg(e.to_string()))?;
    let now = now_str();
    let tx = conn.unchecked_transaction()?;
    let mut updated = 0usize;
    for id in input.ids {
        let changed = match (&input.input_issued, &input.banked) {
            (Some(v1), Some(v2)) => tx.execute(
                "UPDATE invoice_recs SET input_issued=?1, banked=?2, updated_at=?3 WHERE id=?4",
                params![v1, v2, now, id])?,
            (Some(v1), None) => tx.execute(
                "UPDATE invoice_recs SET input_issued=?1, updated_at=?2 WHERE id=?3",
                params![v1, now, id])?,
            (None, Some(v2)) => tx.execute(
                "UPDATE invoice_recs SET banked=?1, updated_at=?2 WHERE id=?3",
                params![v2, now, id])?,
            (None, None) => 0,
        };
        updated += changed;
    }
    tx.commit()?;
    Ok(updated)
}
