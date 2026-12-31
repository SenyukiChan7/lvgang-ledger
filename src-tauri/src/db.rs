use rusqlite::{Connection, Result as SqlResult};

pub fn open(path: &std::path::Path) -> SqlResult<Connection> {
    let conn = Connection::open(path)?;
    conn.pragma_update(None, "journal_mode", "WAL")?;
    conn.pragma_update(None, "synchronous", "NORMAL")?;
    conn.pragma_update(None, "foreign_keys", "ON")?;
    Ok(conn)
}

pub fn init(conn: &Connection) -> SqlResult<()> {
    conn.execute_batch(
        r#"
        CREATE TABLE IF NOT EXISTS sales_docs (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            doc_date TEXT NOT NULL,
            customer_code TEXT NOT NULL,
            ship_note TEXT NOT NULL DEFAULT '',
            remark TEXT NOT NULL DEFAULT '',
            items_json TEXT NOT NULL DEFAULT '[]',
            items_total REAL NOT NULL DEFAULT 0,
            discount REAL NOT NULL DEFAULT 0,
            receivable REAL NOT NULL DEFAULT 0,
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_sales_date ON sales_docs(doc_date);
        CREATE INDEX IF NOT EXISTS idx_sales_customer ON sales_docs(customer_code);

        CREATE TABLE IF NOT EXISTS invoice_recs (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            rec_date TEXT NOT NULL,
            invoice_no TEXT NOT NULL DEFAULT '',
            direction TEXT NOT NULL DEFAULT '销项',
            customer_code TEXT NOT NULL DEFAULT '',
            amount REAL NOT NULL DEFAULT 0,
            input_issued TEXT NOT NULL DEFAULT '不适用',
            banked TEXT NOT NULL DEFAULT '未汇入',
            remark TEXT NOT NULL DEFAULT '',
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_invoice_date ON invoice_recs(rec_date);
        CREATE INDEX IF NOT EXISTS idx_invoice_no ON invoice_recs(invoice_no);
        CREATE INDEX IF NOT EXISTS idx_invoice_customer ON invoice_recs(customer_code);
        CREATE INDEX IF NOT EXISTS idx_invoice_direction ON invoice_recs(direction);

        CREATE TABLE IF NOT EXISTS purchase_docs (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            doc_date TEXT NOT NULL,
            supplier_code TEXT NOT NULL,
            purchase_no TEXT NOT NULL DEFAULT '',
            purchase_note TEXT NOT NULL DEFAULT '',
            items_json TEXT NOT NULL DEFAULT '[]',
            items_total REAL NOT NULL DEFAULT 0,
            discount REAL NOT NULL DEFAULT 0,
            payable REAL NOT NULL DEFAULT 0,
            paid TEXT NOT NULL DEFAULT '否',
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_purchase_date ON purchase_docs(doc_date);
        CREATE INDEX IF NOT EXISTS idx_purchase_supplier ON purchase_docs(supplier_code);
        CREATE INDEX IF NOT EXISTS idx_purchase_no ON purchase_docs(purchase_no);

        CREATE TABLE IF NOT EXISTS expense_recs (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            rec_date TEXT NOT NULL,
            expense_type TEXT NOT NULL,
            customer_code TEXT NOT NULL DEFAULT '',
            amount REAL NOT NULL DEFAULT 0,
            remark TEXT NOT NULL DEFAULT '',
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_expense_date ON expense_recs(rec_date);
        CREATE INDEX IF NOT EXISTS idx_expense_customer ON expense_recs(customer_code);
        CREATE INDEX IF NOT EXISTS idx_expense_type ON expense_recs(expense_type);

        CREATE TABLE IF NOT EXISTS app_meta (
            key TEXT PRIMARY KEY,
            value TEXT NOT NULL
        );
        "#,
    )?;
    Ok(())
}