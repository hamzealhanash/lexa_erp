use crate::error::{AppError, AppResult};
use crate::models::{PersistedStore, UserSettings};
use base64::{engine::general_purpose::STANDARD, Engine};
use serde_json::Value;
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::RwLock;
use tauri_plugin_dialog::DialogExt;

const SETTINGS_FILE: &str = "settings.json";
const MAX_PROFILE_IMAGE_BYTES: u64 = 5 * 1024 * 1024; // 5 MiB

pub struct SettingsService {
    file_path: PathBuf,
    store: RwLock<PersistedStore>,
}

impl SettingsService {
    pub fn init(app_data_dir: &Path) -> AppResult<Self> {
        fs::create_dir_all(app_data_dir)?;
        let file_path = app_data_dir.join(SETTINGS_FILE);

        let store = if file_path.exists() {
            let raw = fs::read_to_string(&file_path)?;
            serde_json::from_str::<PersistedStore>(&raw).unwrap_or_default()
        } else {
            let default_store = PersistedStore::default();
            persist_atomic(&file_path, &default_store)?;
            default_store
        };

        Ok(Self {
            file_path,
            store: RwLock::new(store),
        })
    }

    pub fn get_settings_sync(&self) -> UserSettings {
        self.store
            .read()
            .map(|guard| guard.settings.clone())
            .unwrap_or_default()
    }

    pub fn get_app_version_sync(&self) -> String {
        self.store
            .read()
            .map(|guard| guard.app_version.clone())
            .unwrap_or_else(|_| "0.0.0".to_string())
    }

    pub fn set_app_version_sync(&self, version: &str) -> AppResult<()> {
        let mut guard = self
            .store
            .write()
            .map_err(|_| AppError::Validation("Settings lock poisoned".to_string()))?;
        guard.app_version = version.to_string();
        persist_atomic(&self.file_path, &guard)
    }

    pub fn set_setting_sync(&self, key: &str, value: Value) -> AppResult<bool> {
        let mut guard = self
            .store
            .write()
            .map_err(|_| AppError::Validation("Settings lock poisoned".to_string()))?;

        match key {
            "profilePicture" => {
                guard.settings.profile_picture = value.as_str().map(ToString::to_string);
            }
            "email" => {
                guard.settings.email = value
                    .as_str()
                    .ok_or_else(|| AppError::Validation("email must be a string".to_string()))?
                    .to_string();
            }
            "username" => {
                guard.settings.username = value
                    .as_str()
                    .ok_or_else(|| AppError::Validation("username must be a string".to_string()))?
                    .to_string();
            }
            "theme" => {
                let theme = value
                    .as_str()
                    .ok_or_else(|| AppError::Validation("theme must be a string".to_string()))?;
                if theme != "light" && theme != "dark" {
                    return Err(AppError::Validation(format!("Invalid theme: {theme}")));
                }
                guard.settings.theme = theme.to_string();
            }
            "language" => {
                let lang = value
                    .as_str()
                    .ok_or_else(|| AppError::Validation("language must be a string".to_string()))?;
                if lang != "en" && lang != "ar" {
                    return Err(AppError::Validation(format!("Invalid language: {lang}")));
                }
                guard.settings.language = lang.to_string();
            }
            "lastSeenVersion" => {
                guard.settings.last_seen_version = value.as_str().map(ToString::to_string);
            }
            "pendingChangelog" => {
                guard.settings.pending_changelog = value.as_str().map(ToString::to_string);
            }
            _ => {
                return Err(AppError::Validation(format!("Unknown setting key: {key}")));
            }
        }

        persist_atomic(&self.file_path, &guard)?;
        Ok(true)
    }
}

fn persist_atomic(path: &Path, store: &PersistedStore) -> AppResult<()> {
    let tmp_path = path.with_extension("json.tmp");
    let json = serde_json::to_string_pretty(store)?;
    fs::write(&tmp_path, json)?;
    fs::rename(&tmp_path, path)?;
    Ok(())
}

#[tauri::command]
pub fn get_settings(settings: tauri::State<'_, SettingsService>) -> UserSettings {
    settings.get_settings_sync()
}

#[tauri::command]
pub fn set_setting(
    settings: tauri::State<'_, SettingsService>,
    key: String,
    value: Value,
) -> AppResult<bool> {
    settings.set_setting_sync(&key, value)
}

#[tauri::command]
pub fn get_app_version(app: tauri::AppHandle) -> String {
    app.package_info().version.to_string()
}

#[tauri::command]
pub async fn choose_and_save_profile_picture(
    app: tauri::AppHandle,
) -> AppResult<Option<String>> {
    let (tx, rx) = tokio::sync::oneshot::channel();
    app.dialog()
        .file()
        .add_filter("Images", &["jpg", "jpeg", "png", "webp"])
        .pick_file(move |file_path| {
            let _ = tx.send(file_path);
        });

    let Some(file_path) = rx.await.map_err(|_| AppError::Validation("Dialog closed".to_string()))?
    else {
        return Ok(None);
    };

    let path = file_path
        .into_path()
        .map_err(|e| AppError::Validation(format!("Invalid file path: {e}")))?;

    let metadata = tokio::fs::metadata(&path).await?;
    if metadata.len() > MAX_PROFILE_IMAGE_BYTES {
        return Err(AppError::Validation(
            "Profile picture exceeds 5 MiB size limit".to_string(),
        ));
    }

    let ext = path
        .extension()
        .and_then(|s| s.to_str())
        .unwrap_or("png")
        .to_lowercase();
    let mime = if ext == "jpg" { "jpeg" } else { ext.as_str() };

    let bytes = tokio::fs::read(&path).await?;
    let encoded = STANDARD.encode(bytes);
    Ok(Some(format!("data:image/{mime};base64,{encoded}")))
}
