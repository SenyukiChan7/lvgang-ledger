mod commands;
mod db;
mod error;
mod models;
mod paths;

use std::sync::Mutex;
use tauri::Manager;

pub struct AppState {
    pub db: Mutex<rusqlite::Connection>,
}

pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .setup(|app| {
            let data_dir = paths::data_dir();
            std::fs::create_dir_all(&data_dir)?;
            let db_path = paths::db_path();
            let conn = db::open(&db_path)?;
            db::init(&conn)?;
            app.manage(AppState { db: Mutex::new(conn) });

            if let Some(window) = app.get_webview_window("main") {
                if let Ok(Some(monitor)) = window.current_monitor() {
                    let scale = monitor.scale_factor();
                    let logical = monitor.size().to_logical::<f64>(scale);
                    let max_w = logical.width * 0.92;
                    let max_h = logical.height * 0.90;
                    if let Ok(size) = window.inner_size() {
                        let cur = size.to_logical::<f64>(scale);
                        if cur.width > max_w || cur.height > max_h {
                            let _ = window.set_size(tauri::Size::Logical(
                                tauri::LogicalSize::new(cur.width.min(max_w), cur.height.min(max_h)),
                            ));
                        }
                    }
                    let _ = window.center();
                }
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::common::get_app_info,
            commands::sales::list_sales,
            commands::sales::get_sales,
            commands::sales::save_sales,
            commands::sales::delete_sales,
            commands::invoices::list_invoices,
            commands::invoices::get_invoice,
            commands::invoices::save_invoice,
            commands::invoices::delete_invoice,
            commands::invoices::batch_update_invoices,
            commands::purchases::list_purchases,
            commands::purchases::get_purchase,
            commands::purchases::save_purchase,
            commands::purchases::delete_purchase,
            commands::purchases::batch_update_purchases,
            commands::expenses::list_expenses,
            commands::expenses::save_expense,
            commands::expenses::delete_expense,
            commands::expenses::list_expense_types
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
