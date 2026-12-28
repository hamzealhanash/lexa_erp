use crate::error::{AppError, AppResult};
use crate::models::{PrintData, PrintResult};
use std::process::Command;

fn escape_html(input: &str) -> String {
    input
        .replace('&', "&amp;")
        .replace('<', "&lt;")
        .replace('>', "&gt;")
        .replace('"', "&quot;")
        .replace('\'', "&#39;")
}

fn format_price(value: Option<f64>) -> String {
    let v = value.unwrap_or(0.0);
    if (v.fract()).abs() < f64::EPSILON {
        format!("{} ل.س", v as i64)
    } else {
        format!("{v:.2} ل.س")
    }
}

fn build_receipt_html(data: &PrintData) -> String {
    let bill_id = data.bill.bill_id.unwrap_or(0);
    let location = escape_html(data.bill.location.as_deref().unwrap_or("N/A"));
    let seller = escape_html(data.bill.seller.as_deref().unwrap_or("N/A"));
    let store_name = escape_html(data.bill.store_name.as_deref().unwrap_or("N/A"));
    let issue_date = escape_html(&data.bill.issue_date);

    let mut rows_html = String::new();
    for p in &data.perches {
        let item_name = escape_html(p.item_name.as_deref().unwrap_or(&p.item_id));
        let price = format_price(p.price);
        let total = format_price(p.total_price);
        rows_html.push_str(&format!(
            "<tr><td>{total}</td><td>{}</td><td>{price}</td><td>{item_name}</td></tr>",
            p.quantity
        ));
    }

    format!(
        r#"<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
<meta charset="UTF-8">
<style>
  @page {{ size: 80mm auto; margin: 0; }}
  body {{ width: 80mm; margin: 0; padding: 6px; font-family: sans-serif; font-size: 12px; color: #000; }}
  .header {{ display: flex; justify-content: space-between; align-items: center; border-bottom: 1px solid #000; padding-bottom: 6px; }}
  .title {{ font-size: 20px; font-weight: 700; }}
  .meta {{ width: 100%; margin-top: 8px; border-collapse: collapse; }}
  .meta td {{ padding: 2px 0; }}
  .items {{ width: 100%; margin-top: 8px; border-collapse: collapse; border: 1px solid #ddd; }}
  .items th {{ background: #000; color: #fff; padding: 4px; text-align: right; }}
  .items td {{ border: 0.5px solid #ddd; padding: 4px; text-align: right; }}
  .barcode {{ text-align: center; margin-top: 10px; font-family: monospace; font-size: 14px; letter-spacing: 2px; }}
</style>
</head>
<body>
  <div class="header">
    <span class="title">Lexa ERP</span>
    <span>#{bill_id}</span>
  </div>
  <table class="meta">
    <tr><td>الفاتورة:</td><td>#{bill_id}</td></tr>
    <tr><td>التاريخ:</td><td>{issue_date}</td></tr>
    <tr><td>الموقع:</td><td>{location}</td></tr>
    <tr><td>البائع:</td><td>{seller}</td></tr>
    <tr><td>المتجر:</td><td>{store_name}</td></tr>
    <tr><td>الكمية:</td><td>{}</td></tr>
    <tr><td>المجموع:</td><td>{}</td></tr>
  </table>
  <table class="items">
    <thead>
      <tr><th>المجموع</th><th>الكمية</th><th>السعر</th><th>الصنف</th></tr>
    </thead>
    <tbody>
      {rows_html}
    </tbody>
  </table>
  <div class="barcode">*{bill_id}*</div>
</body>
</html>"#,
        data.bill.total_quantity,
        format_price(Some(data.bill.total_bill))
    )
}

#[tauri::command]
pub async fn print_bill(data: PrintData) -> PrintResult {
    let html = build_receipt_html(&data);
    let bill_id = data.bill.bill_id.unwrap_or(0);

    let result = tokio::task::spawn_blocking(move || -> AppResult<()> {
        let temp_path = std::env::temp_dir().join(format!("lexa_bill_{bill_id}.html"));
        std::fs::write(&temp_path, html)?;
        let configured_printer = std::env::var("LEXA_PRINTER_NAME").ok();

        let output = {
            #[cfg(unix)]
            {
                let target_printer = configured_printer.as_deref().unwrap_or("XP-80C");
                let first = Command::new("lp")
                    .arg("-d")
                    .arg(target_printer)
                    .arg(&temp_path)
                    .output();

                // If no explicit printer was configured and XP-80C isn't available, fall back to system default
                match first {
                    Ok(out) if out.status.success() => Ok(out),
                    Ok(out) if configured_printer.is_none() => {
                        let fallback = Command::new("lp").arg(&temp_path).output();
                        match fallback {
                            Ok(fb) if fb.status.success() => Ok(fb),
                            Ok(fb) => Ok(fb),
                            Err(_) => Ok(out),
                        }
                    }
                    other => other,
                }
            }

            #[cfg(target_os = "windows")]
            {
                let _ = &configured_printer;
                let ps_script = format!(
                    "Start-Process -FilePath '{}' -Verb Print",
                    temp_path.to_string_lossy().replace('\'', "''")
                );
                Command::new("powershell")
                    .args(["-NoProfile", "-Command", &ps_script])
                    .output()
            }
        };

        let _ = std::fs::remove_file(&temp_path);

        match output {
            Ok(out) if out.status.success() => Ok(()),
            Ok(out) => {
                let stderr = String::from_utf8_lossy(&out.stderr).trim().to_string();
                let msg = if stderr.is_empty() {
                    format!("Print command exited with {}", out.status)
                } else {
                    stderr
                };
                eprintln!("[PrintService] {msg}");
                Err(AppError::Print(msg))
            }
            Err(e) => {
                let msg = format!("Failed to invoke printer: {e}");
                eprintln!("[PrintService] {msg}");
                Err(AppError::Print(msg))
            }
        }
    })
    .await;

    match result {
        Ok(Ok(())) => PrintResult {
            success: true,
            error: None,
        },
        Ok(Err(e)) => {
            eprintln!("[PrintService] Print failed: {e}");
            PrintResult {
                success: false,
                error: Some(e.to_string()),
            }
        }
        Err(e) => {
            eprintln!("[PrintService] Print task error: {e}");
            PrintResult {
                success: false,
                error: Some(e.to_string()),
            }
        }
    }
}
