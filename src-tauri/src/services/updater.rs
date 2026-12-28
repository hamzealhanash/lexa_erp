use crate::error::{AppError, AppResult};
use crate::models::{DownloadProgress, UpdateStatus};
use std::sync::Mutex;
use tauri::Emitter;
use tauri_plugin_updater::{Update, UpdaterExt};

pub struct UpdateManager {
    pending_update: Mutex<Option<Update>>,
}

impl Default for UpdateManager {
    fn default() -> Self {
        Self {
            pending_update: Mutex::new(None),
        }
    }
}

#[tauri::command]
pub async fn check_for_updates(
    app: tauri::AppHandle,
    state: tauri::State<'_, UpdateManager>,
) -> AppResult<UpdateStatus> {
    let current_version = app.package_info().version.to_string();

    let updater = match app.updater() {
        Ok(u) => u,
        Err(e) => {
            return Ok(UpdateStatus::Error {
                message: e.to_string(),
            })
        }
    };

    match updater.check().await {
        Ok(Some(update)) => {
            let latest_version = update.version.clone();
            let release_notes = update.body.clone();
            if let Ok(mut guard) = state.pending_update.lock() {
                *guard = Some(update);
            }
            Ok(UpdateStatus::UpdateAvailable {
                current_version,
                latest_version,
                release_notes,
            })
        }
        Ok(None) => Ok(UpdateStatus::UpToDate { current_version }),
        Err(e) => Ok(UpdateStatus::Error {
            message: e.to_string(),
        }),
    }
}

#[tauri::command]
pub async fn download_update(
    app: tauri::AppHandle,
    state: tauri::State<'_, UpdateManager>,
) -> AppResult<UpdateStatus> {
    let update = {
        let mut guard = state
            .pending_update
            .lock()
            .map_err(|_| AppError::Update("Update state lock poisoned".to_string()))?;
        guard.take()
    };

    let Some(update) = update else {
        return Ok(UpdateStatus::Error {
            message: "No pending update available. Check for updates first.".to_string(),
        });
    };

    let latest_version = update.version.clone();
    let app_handle = app.clone();
    let mut transferred: u64 = 0;

    let result = update
        .download_and_install(
            move |chunk_length, content_length| {
                transferred += chunk_length as u64;
                let total = content_length.unwrap_or(0);
                let percent = if total > 0 {
                    ((transferred as f64 / total as f64) * 100.0).round() as u32
                } else {
                    0
                };
                let _ = app_handle.emit(
                    "update-download-progress",
                    DownloadProgress {
                        percent,
                        transferred,
                        total,
                    },
                );
            },
            || {},
        )
        .await;

    match result {
        Ok(()) => Ok(UpdateStatus::Downloaded { latest_version }),
        Err(e) => Ok(UpdateStatus::Error {
            message: e.to_string(),
        }),
    }
}

#[tauri::command]
pub fn install_update(app: tauri::AppHandle) {
    app.restart();
}
