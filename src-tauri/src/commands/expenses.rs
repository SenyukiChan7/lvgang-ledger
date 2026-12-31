use chrono::Local;
use rusqlite::{params, Connection};
use tauri::State;

use crate::error::{AppError, AppResult};
use crate::models::{ExpenseInput, ExpenseRec, Filter, Paged};
use crate::AppState;

fn round2(v: f64) -> f64 { (v * 100.0).round() / 100.0 }
fn now_str() -> String { Local::now().format("%Y-%m-%dT%H:%M:%S").to_string() }

fn row_to_expense(row: &rusqlite::Row<'_>) -> rusqlite::Result<ExpenseRec> {
    Ok(ExpenseRec {
        id: row.get(0)?, rec_date: row.get(1)?, expense_type: row.get(2)?,
        customer_code: row.get(3)?, amount: row.get(4)?, remark: row.get(5)?,
        created_at: row.get(6)?, updated_at: row.get(7)?,
    })
}

fn fetch_expense(conn: &Connection, id: i64) -> AppResult<ExpenseRec> {
    let rec = conn.query_row(
        "SELECT id, rec_date, expense_type, customer_code, amount, remark, created_at, updated_at
         FROM expense_recs WHERE id = ?1",
        params![id], row_to_expense,
    )?;
    Ok(rec)
}

#[tauri::command]
pub fn list_expenses(state: State<'_, AppState>, filter: Filter) -> AppResult<Paged<ExpenseRec>> {
    let conn = state.db.lock().map_err(|e| AppError::Msg(e.to_string()))?;
    let page = filter.page.unwrap_or(1).max(1);
    let page_size = filter.page_size.unwrap_or(20).clamp(1, 200);
    let offset = (page - 1) as i64 * page_size as i64;
    let keyword = filter.keyword.unwrap_or_default().trim().to_string();
    let has_kw = !keyword.is_empty();
    let kw = format!("%{}%", keyword);
    let where_sql = if has_kw {
        "WHERE (expense_type LIKE ?1 OR customer_code LIKE ?1 OR remark LIKE ?1)"
    } else { "" };
    let total: i64 = if has_kw {
        conn.query_row(&format!("SELECT COUNT(*) FROM expense_recs {}", where_sql), params![kw], |r| r.get(0))?
    } else {
        conn.query_row("SELECT COUNT(*) FROM expense_recs", [], |r| r.get(0))?
    };
    let sql = format!(
        "SELECT id, rec_date, expense_type, customer_code, amount, remark, created_at, updated_at
         FROM expense_recs {} ORDER BY rec_date DESC, id DESC LIMIT ?{} OFFSET ?{}",
        where_sql, if has_kw {2} else {1}, if has_kw {3} else {2}
    );
    let mut stmt = conn.prepare(&sql)?;
    let items: Vec<ExpenseRec> = if has_kw {
        stmt.query_map(params![kw, page_size as i64, offset], row_to_expense)?.collect::<rusqlite::Result<Vec<_>>>()?
    } else {
        stmt.query_map(params![page_size as i64, offset], row_to_expense)?.collect::<rusqlite::Result<Vec<_>>>()?
    };
    Ok(Paged { items, total, page, page_size })
}

#[tauri::command]
pub fn save_expense(state: State<'_, AppState>, input: ExpenseInput) -> AppResult<ExpenseRec> {
    let expense_type = input.expense_type.trim().to_string();
    if expense_type.is_empty() { return Err(AppError::Msg("费用类型必填".into())); }
    let rec_date = if input.rec_date.trim().is_empty() {
        Local::now().format("%Y-%m-%d").to_string()
    } else { input.rec_date.trim().to_string() };
    let amount = round2(input.amount);
    let now = now_str();
    let conn = state.db.lock().map_err(|e| AppError::Msg(e.to_string()))?;
    if let Some(id) = input.id {
        let changed = conn.execute(
            "UPDATE expense_recs SET rec_date=?1, expense_type=?2, customer_code=?3,
                amount=?4, remark=?5, updated_at=?6 WHERE id=?7",
            params![rec_date, expense_type, input.customer_code.trim(), amount, input.remark.trim(), now, id],
        )?;
        if changed == 0 { return Err(AppError::Msg("费用记录不存在".into())); }
        fetch_expense(&conn, id)
    } else {
        conn.execute(
            "INSERT INTO expense_recs (rec_date, expense_type, customer_code, amount, remark, created_at, updated_at)
             VALUES (?1,?2,?3,?4,?5,?6,?6)",
            params![rec_date, expense_type, input.customer_code.trim(), amount, input.remark.trim(), now],
        )?;
        let id = conn.last_insert_rowid();
        fetch_expense(&conn, id)
    }
}

#[tauri::command]
pub fn delete_expense(state: State<'_, AppState>, id: i64) -> AppResult<()> {
    let conn = state.db.lock().map_err(|e| AppError::Msg(e.to_string()))?;
    conn.execute("DELETE FROM expense_recs WHERE id = ?1", params![id])?;
    Ok(())
}

#[tauri::command]
pub fn list_expense_types(state: State<'_, AppState>) -> AppResult<Vec<String>> {
    let conn = state.db.lock().map_err(|e| AppError::Msg(e.to_string()))?;
    let mut stmt = conn.prepare(
        "SELECT DISTINCT expense_type FROM expense_recs
         WHERE TRIM(expense_type) != '' ORDER BY expense_type"
    )?;
    let rows = stmt.query_map([], |r| r.get::<_, String>(0))?;
    let mut types = Vec::new();
    for r in rows { types.push(r?); }
    Ok(types)
}
