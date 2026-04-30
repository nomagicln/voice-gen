pub fn table(headers: &[&str], rows: &[Vec<String>]) -> String {
    let mut widths = headers
        .iter()
        .map(|header| header.len())
        .collect::<Vec<_>>();
    for row in rows {
        for (idx, value) in row.iter().enumerate() {
            if idx < widths.len() {
                widths[idx] = widths[idx].max(value.len());
            }
        }
    }

    let header = headers
        .iter()
        .enumerate()
        .map(|(idx, value)| pad(value, widths[idx]))
        .collect::<Vec<_>>()
        .join("  ");
    let sep = widths
        .iter()
        .map(|width| "-".repeat(*width))
        .collect::<Vec<_>>()
        .join("  ");
    if rows.is_empty() {
        return format!("{header}\n{sep}");
    }

    let body = rows
        .iter()
        .map(|row| {
            row.iter()
                .enumerate()
                .map(|(idx, value)| pad(value, widths[idx]))
                .collect::<Vec<_>>()
                .join("  ")
        })
        .collect::<Vec<_>>()
        .join("\n");
    format!("{header}\n{sep}\n{body}")
}

pub fn kv(pairs: &[(&str, String)]) -> String {
    let width = pairs.iter().map(|(key, _)| key.len()).max().unwrap_or(0);
    pairs
        .iter()
        .map(|(key, value)| format!("{}  {}", pad(key, width), value))
        .collect::<Vec<_>>()
        .join("\n")
}

fn pad(value: &str, width: usize) -> String {
    format!("{value:<width$}")
}
