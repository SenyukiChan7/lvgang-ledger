use tauri::State;

use crate::paths;
use crate::AppState;

#[derive(serde::Serialize)]
pub struct AppInfo {
    pub exe_dir: String,
    pub data_dir: String,
    pub db_path: String,
    pub backup_root: String,
    pub version: String,
}

#[tauri::command]
pub fn get_app_info(state: State<'_, AppState>) -> Result<AppInfo, String> {
    // 简单验证数据库连接可用
    let _guard = state.db.lock().map_err(|e| e.to_string())?;
    Ok(AppInfo {
        exe_dir: paths::exe_dir().to_string_lossy().to_string(),
        data_dir: paths::data_dir().to_string_lossy().to_string(),
        db_path: paths::db_path().to_string_lossy().to_string(),
        backup_root: paths::backup_root().to_string_lossy().to_string(),
        version: env!("CARGO_PKG_VERSION").to_string(),
    })
}