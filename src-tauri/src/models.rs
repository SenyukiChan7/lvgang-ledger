use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
pub struct Item {
    #[serde(default)]
    pub name: String,
    #[serde(default)]
    pub spec: String,
    #[serde(default)]
    pub unit: String,
    #[serde(default)]
    pub qty: f64,
    #[serde(default)]
    pub price: f64,
    #[serde(default)]
    pub amount: f64,
    #[serde(default)]
    pub remark: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SalesDoc {
    pub id: i64,
    pub doc_date: String,
    pub customer_code: String,
    pub ship_note: String,
    pub remark: String,
    pub items: Vec<Item>,
    pub items_total: f64,
    pub discount: f64,
    pub receivable: f64,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Debug, Clone, Deserialize)]
pub struct SalesDocInput {
    pub id: Option<i64>,
    pub doc_date: String,
    pub customer_code: String,
    #[serde(default)]
    pub ship_note: String,
    #[serde(default)]
    pub remark: String,
    #[serde(default)]
    pub items: Vec<Item>,
    #[serde(default)]
    pub discount: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct InvoiceRec {
    pub id: i64,
    pub rec_date: String,
    pub invoice_no: String,
    pub direction: String,
    pub customer_code: String,
    pub amount: f64,
    pub input_issued: String,
    pub banked: String,
    pub remark: String,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Debug, Clone, Deserialize)]
pub struct InvoiceInput {
    pub id: Option<i64>,
    pub rec_date: String,
    #[serde(default)]
    pub invoice_no: String,
    #[serde(default)]
    pub direction: String,
    #[serde(default)]
    pub customer_code: String,
    #[serde(default)]
    pub amount: f64,
    #[serde(default)]
    pub input_issued: String,
    #[serde(default)]
    pub banked: String,
    #[serde(default)]
    pub remark: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PurchaseDoc {
    pub id: i64,
    pub doc_date: String,
    pub supplier_code: String,
    pub purchase_no: String,
    pub purchase_note: String,
    pub items: Vec<Item>,
    pub items_total: f64,
    pub discount: f64,
    pub payable: f64,
    pub paid: String,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Debug, Clone, Deserialize)]
pub struct PurchaseDocInput {
    pub id: Option<i64>,
    pub doc_date: String,
    pub supplier_code: String,
    #[serde(default)]
    pub purchase_no: String,
    #[serde(default)]
    pub purchase_note: String,
    #[serde(default)]
    pub items: Vec<Item>,
    #[serde(default)]
    pub discount: f64,
    #[serde(default)]
    pub paid: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ExpenseRec {
    pub id: i64,
    pub rec_date: String,
    pub expense_type: String,
    pub customer_code: String,
    pub amount: f64,
    pub remark: String,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Debug, Clone, Deserialize)]
pub struct ExpenseInput {
    pub id: Option<i64>,
    pub rec_date: String,
    pub expense_type: String,
    #[serde(default)]
    pub customer_code: String,
    #[serde(default)]
    pub amount: f64,
    #[serde(default)]
    pub remark: String,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct Filter {
    pub year: Option<String>,
    pub month: Option<String>,
    pub customer: Option<String>,
    pub supplier: Option<String>,
    pub direction: Option<String>,
    pub input_issued: Option<String>,
    pub banked: Option<String>,
    pub paid: Option<String>,
    pub expense_type: Option<String>,
    pub keyword: Option<String>,
    pub page: Option<u32>,
    pub page_size: Option<u32>,
    pub group_by: Option<String>,
    pub sort: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
pub struct Paged<T> {
    pub items: Vec<T>,
    pub total: i64,
    pub page: u32,
    pub page_size: u32,
}
