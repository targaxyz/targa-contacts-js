//! Reads a JSON array of texts on stdin, writes {"labels": [...], "cases": [{"text", "found"}]}.
use std::io::Read;
use targa_contacts::{find, labels};

fn main() {
    let mut input = String::new();
    std::io::stdin().read_to_string(&mut input).unwrap();
    let texts: Vec<String> = serde_json::from_str(&input).unwrap();
    let cases: Vec<serde_json::Value> = texts
        .iter()
        .map(|t| serde_json::json!({"text": t, "found": find(t)}))
        .collect();
    let out = serde_json::json!({"labels": labels(), "cases": cases});
    println!("{}", serde_json::to_string(&out).unwrap());
}
