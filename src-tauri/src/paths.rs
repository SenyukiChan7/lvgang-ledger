use std::path::PathBuf;

pub fn exe_dir() -> PathBuf {
    std::env::current_exe()
        .ok()
        .and_then(|p| p.parent().map(|p| p.to_path_buf()))
        .unwrap_or_else(|| std::env::current_dir().unwrap_or_else(|_| PathBuf::from(".")))
}

pub fn data_dir() -> PathBuf {
    exe_dir().join("账目数据")
}

pub fn db_path() -> PathBuf {
    data_dir().join("ledger.db")
}

pub fn backup_root() -> PathBuf {
    data_dir().join("backups")
}

pub fn backup_dir(module: &str) -> PathBuf {
    backup_root().join(module)
}
