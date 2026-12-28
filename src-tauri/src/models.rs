use serde::{Deserialize, Deserializer, Serialize};

/// Deserializes either a boolean or a string into a normalized status string.
fn deserialize_status_string<'de, D>(deserializer: D) -> Result<String, D::Error>
where
    D: Deserializer<'de>,
{
    #[derive(Deserialize)]
    #[serde(untagged)]
    enum StringOrBool {
        Str(String),
        Bool(bool),
    }

    match StringOrBool::deserialize(deserializer)? {
        StringOrBool::Str(s) => Ok(s),
        StringOrBool::Bool(b) => Ok(if b { "true" } else { "false" }.to_string()),
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Item {
    pub item_id: Option<String>,
    pub item_name: String,
    pub company_name: Option<String>,
    pub company_id: Option<i64>,
    pub quantity: Option<i64>,
    pub price: f64,
    pub total_price: Option<f64>,
    pub seller: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Bill {
    pub bill_id: Option<i64>,
    pub issue_date: String,
    pub location: Option<String>,
    pub total_bill: f64,
    pub total_quantity: i64,
    pub store_id: Option<i64>,
    pub store_name: Option<String>,
    pub seller: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Purchase {
    pub purchase_id: Option<i64>,
    pub bill_id: i64,
    pub item_id: String,
    pub item_name: Option<String>,
    pub quantity: i64,
    pub price: Option<f64>,
    pub total_price: Option<f64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CollectionInput {
    pub payment_id: Option<i64>,
    pub payment_date: String,
    pub bill_id: i64,
    pub store_id: Option<i64>,
    pub store_name: Option<String>,
    pub seller: Option<String>,
    pub amount_total: f64,
    pub amount_received: f64,
    pub amount_remaining: Option<f64>,
    #[serde(deserialize_with = "deserialize_status_string")]
    pub collection_status: String,
    #[serde(deserialize_with = "deserialize_status_string")]
    pub delivery_status: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Collection {
    pub payment_id: i64,
    pub payment_date: String,
    pub bill_id: i64,
    pub store_id: i64,
    pub amount_total: f64,
    pub amount_received: f64,
    pub amount_remaining: f64,
    pub collection_status: String,
    pub delivery_status: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Company {
    pub company_id: Option<i64>,
    pub company_name: String,
    pub contract_id: i64,
    pub extra_services: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Contract {
    pub contract_id: Option<i64>,
    pub contract_name: String,
    pub percentage: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ViewRecord {
    pub bill_id: i64,
    pub quantity: i64,
    pub issue_date: String,
    pub store_name: String,
    pub total_bill: f64,
    pub delivery_status: Option<String>,
    pub collection_status: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ViewCompanySale {
    pub period: String,
    pub item_id: String,
    pub item: String,
    pub company_id: i64,
    pub company_name: String,
    pub price: f64,
    pub quantity: i64,
    pub total_price: f64,
    pub bills: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ViewItemSale {
    pub item_id: String,
    pub item: String,
    pub total_quantity: i64,
    pub price: f64,
    pub total_revenue: f64,
    pub issue_date: String,
    pub note: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UserSettings {
    pub profile_picture: Option<String>,
    pub email: String,
    pub username: String,
    pub theme: String,
    pub language: String,
    pub last_seen_version: Option<String>,
    pub pending_changelog: Option<String>,
}

impl Default for UserSettings {
    fn default() -> Self {
        Self {
            profile_picture: Some(String::new()),
            email: String::new(),
            username: whoami::username(),
            theme: "dark".to_string(),
            language: "en".to_string(),
            last_seen_version: Some("0.0.0".to_string()),
            pending_changelog: Some(String::new()),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PersistedStore {
    pub app_version: String,
    pub settings: UserSettings,
}

impl Default for PersistedStore {
    fn default() -> Self {
        Self {
            app_version: "0.0.0".to_string(),
            settings: UserSettings::default(),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(tag = "status", rename_all = "kebab-case")]
pub enum UpdateStatus {
    UpToDate {
        #[serde(rename = "currentVersion")]
        current_version: String,
    },
    UpdateAvailable {
        #[serde(rename = "currentVersion")]
        current_version: String,
        #[serde(rename = "latestVersion")]
        latest_version: String,
        #[serde(rename = "releaseNotes")]
        release_notes: Option<String>,
    },
    Downloading {
        percent: u32,
    },
    Downloaded {
        #[serde(rename = "latestVersion")]
        latest_version: String,
    },
    Error {
        message: String,
    },
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DownloadProgress {
    pub percent: u32,
    pub transferred: u64,
    pub total: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PrintData {
    pub bill: Bill,
    pub perches: Vec<Purchase>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PrintResult {
    pub success: bool,
    pub error: Option<String>,
}
