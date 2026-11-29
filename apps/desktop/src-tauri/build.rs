fn main() {
    // `tauri build` makes the real files first (scripts/sidecar.ts). Debug builds run the tutor with Bun from the repo,
    // so placeholders let `tauri dev` and `cargo check` build without them.
    let target = std::env::var("TARGET").unwrap_or_default();
    let ext = if target.contains("windows") { ".exe" } else { "" };
    let bin = std::path::PathBuf::from(format!("binaries/bun-{target}{ext}"));
    if !bin.exists() {
        std::fs::create_dir_all("binaries").ok();
        std::fs::write(&bin, b"").ok();
    }
    std::fs::create_dir_all("sidecar/tutor").ok();
    tauri_build::build()
}
