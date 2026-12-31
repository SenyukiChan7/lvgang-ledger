use chrono::Local;
use rusqlite::params;
use tauri::State;

use crate::error::{AppError, AppResult};
use crate::models::{Filter, Item, Paged, SalesDoc, SalesDocInput};
use crate::AppState;

fn round2(v: f64) -> f64 {
    (v * 100.0).round() / 100.0
}

fn now_str() -> String {
    Local::now().format("%Y-%m-%dT%H:%M:%S").to_string()
}

fn row_to_doc(row: &rusqlite::Row<'_>) -> rusqlite::Result<SalesDoc> {
    let items_json: String = row.get(5)?;
    let items: Vec<Item> = serde_json::from_str(&items_json).unwrap_or_default();
    Ok(SalesDoc {
        id: row.get(0)?,
        doc_date: row.get(1)?,
        customer_code: row.get(2)?,
        ship_note: row.get(3)?,
        remark: row.get(4)?,
        items,
        items_total: row.get(6)?,
        discount: row.get(7)?,
        receivable: row.get(8)?,
        created_at: row.get(9)?,
        updated_at: row.get(10)?,
    })
}

#[tauri::command]
pub fn list_sales(
    state: State<'_, AppState>,
    filter: Filter,
) -> AppResult<Paged<SalesDoc>> {
    let conn = state.db.lock().map_err(|e| AppError::Msg(e.to_string()))?;

    let page = filter.page.unwrap_or(1).max(1);
    let page_size = filter.page_size.unwrap_or(20).clamp(1, 200);
    let offset = (page - 1) as i64 * page_size as i64;

    let keyword = filter.keyword.unwrap_or_default().trim().to_string();
    let has_kw = !keyword.is_empty();
    let kw = format!("%{}%", keyword);

    let where_sql = if has_kw {
        "WHERE (
            customer_code LIKE ?1 OR
            ship_note LIKE ?1 OR
            remark LIKE ?1 OR
            EXISTS (
                SELECT 1 FROM json_each(sales_docs.items_json) je
                WHERE COALESCE(json_extract(je.value, '$.name'), '') LIKE ?1
                   OR COALESCE(json_extract(je.value, '$.spec'), '') LIKE ?1
                   OR COALESCE(json_extract(je.value, '$.remark'), '') LIKE ?1
            )
        )"
    } else {
        ""
    };

    let total: i64 = if has_kw {
        conn.query_row(
            &format!("SELECT COUNT(*) FROM sales_docs {}", where_sql),
            params![kw],
            |r| r.get(0),
        )?
    } else {
        conn.query_row("SELECT COUNT(*) FROM sales_docs", [], |r| r.get(0))?
    };

    let sql = format!(
        "SELECT id, doc_date, customer_code, ship_note, remark, items_json,
                items_total, discount, receivable, created_at, updated_at
         FROM sales_docs {} ORDER BY doc_date DESC, id DESC LIMIT ?{} OFFSET ?{}",
        where_sql,
        if has_kw { 2 } else { 1 },
        if has_kw { 3 } else { 2 }
    );

    let mut stmt = conn.prepare(&sql)?;
    let items: Vec<SalesDoc> = if has_kw {
        stmt.query_map(params![kw, page_size as i64, offset], row_to_doc)?
            .collect::<rusqlite::Result<Vec<_>>>()?
    } else {
        stmt.query_map(params![page_size as i64, offset], row_to_doc)?
            .collect::<rusqlite::Result<Vec<_>>>()?
    };

    Ok(Paged {
        items,
        total,
        page,
        page_size,
    })
}

#[tauri::command]
pub fn get_sales(state: State<'_, AppState>, id: i64) -> AppResult<SalesDoc> {
    let conn = state.db.lock().map_err(|e| AppError::Msg(e.to_string()))?;
    let doc = conn.query_row(
        "SELECT id, doc_date, customer_code, ship_note, remark, items_json,
                items_total, discount, receivable, created_at, updated_at
         FROM sales_docs WHERE id = ?1",
        params![id],
        row_to_doc,
    )?;
    Ok(doc)
}

#[tauri::command]
pub fn save_sales(state: State<'_, AppState>, input: SalesDocInput) -> AppResult<SalesDoc> {
    let customer = input.customer_code.trim().to_string();
    if customer.is_empty() {
        return Err(AppError::Msg("客户代号必填".into()));
    }
    let doc_date = if input.doc_date.trim().is_empty() {
        Local::now().format("%Y-%m-%d").to_string()
    } else {
        input.doc_date.trim().to_string()
    };

    let items: Vec<Item> = input.items.into_iter().map(|mut it| {
        it.amount = round2(it.amount);
        it.qty = round2(it.qty);
        it.price = round2(it.price);
        it
    }).collect();

    let items_total = round2(items.iter().map(|i| i.amount).sum::<f64>());
    let discount = round2(input.discount);
    let receivable = round2(items_total - discount);
    let items_json = serde_json::to_string(&items)?;
    let now = now_str();

    let conn = state.db.lock().map_err(|e| AppError::Msg(e.to_string()))?;

    if let Some(id) = input.id {
        let changed = conn.execute(
            "UPDATE sales_docs
             SET doc_date=?1, customer_code=?2, ship_note=?3, remark=?4,
                 items_json=?5, items_total=?6, discount=?7, receivable=?8, updated_at=?9
             WHERE id=?10",
            params![
                doc_date, customer, input.ship_note, input.remark,
                items_json, items_total, discount, receivable, now, id
            ],
        )?;
        if changed == 0 {
            return Err(AppError::Msg("单据不存在".into()));
        }
        drop(conn);
        get_sales(state, id)
    } else {
        conn.execute(
            "INSERT INTO sales_docs
             (doc_date, customer_code, ship_note, remark, items_json,
              items_total, discount, receivable, created_at, updated_at)
             VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?9)",
            params![
                doc_date, customer, input.ship_note, input.remark,
                items_json, items_total, discount, receivable, now
            ],
        )?;
        let id = conn.last_insert_rowid();
        drop(conn);
        get_sales(state, id)
    }
}

#[tauri::command]
pub fn delete_sales(state: State<'_, AppState>, id: i64) -> AppResult<()> {
    let conn = state.db.lock().map_err(|e| AppError::Msg(e.to_string()))?;
    conn.execute("DELETE FROM sales_docs WHERE id = ?1", params![id])?;
    Ok(())
}
