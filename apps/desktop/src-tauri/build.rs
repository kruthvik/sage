fn main() {
    // `tauri build` makes the real files first (scripts/sidecar.ts). Debug builds run the tutor with Bun from the repo,
    // so placeholders let `tauri dev` and `cargo check` build without them.
    let target = std::env::var("TARGET").unwrap_or_default();
    let ext = if target.contains("windows") {
        ".exe"
    } else {
        ""
    };
    let bin = std::path::PathBuf::from(format!("binaries/bun-{target}{ext}"));
    if !bin.exists() {
        std::fs::create_dir_all("binaries").ok();
        std::fs::write(&bin, b"").ok();
    }
    std::fs::create_dir_all("sidecar").ok();
    for f in ["sidecar/tutor.tgz", "sidecar/stamp.txt"] {
        if !std::path::Path::new(f).exists() {
            std::fs::write(f, b"").ok(); // debug builds never unpack these (lib.rs sync_runtime runs only in release)
        }
    }
    let manifest = tauri_build::AppManifest::new().commands(&[
        "pi_send",
        "sidecar_status",
        "sidecar_restart",
        "sage_cli",
        "list_sessions",
        "delete_session",
        "open_pi_terminal",
        "source_reader",
        "read_study_file",
        "save_recap_audio",
        "read_image",
    ]);
    tauri_build::try_build(tauri_build::Attributes::new().app_manifest(manifest))
        .expect("failed to build Sage Tauri permissions");
}
