use tauri::{AppHandle, Manager, Url, Webview};

#[derive(serde::Deserialize)]
#[serde(rename_all = "camelCase", tag = "type")]
pub enum Action {
    Create {
        x: f64,
        y: f64,
        width: f64,
        height: f64,
    },
    Attach {
        url: Url,
    },
    Navigate {
        url: Url,
    },
    Back,
    Forward,
    Reload,
}

#[tauri::command]
pub async fn source_reader(
    app: AppHandle,
    webview: Webview,
    label: String,
    action: Action,
) -> Result<(), String> {
    if webview.label() != "main" || !label.starts_with("page-") {
        return Err("Invalid source WebView".into());
    }
    if let Action::Create {
        x,
        y,
        width,
        height,
    } = action
    {
        use tauri::{
            webview::{NewWindowResponse, WebviewBuilder},
            Emitter, LogicalPosition, LogicalSize, WebviewUrl,
        };
        let (host, id) = (app.clone(), label.clone());
        let builder = WebviewBuilder::new(
            label,
            WebviewUrl::External(Url::parse("about:blank").unwrap()),
        )
        .on_new_window(move |url, _| {
            if matches!(url.scheme(), "http" | "https") && url.host().is_some() {
                let _ = host.emit_to(
                    "main",
                    "source-reader-load",
                    serde_json::json!({"label": id, "status": "popup", "url": url}),
                );
            }
            NewWindowResponse::Deny
        });
        webview
            .window()
            .add_child(
                builder,
                LogicalPosition::new(x, y),
                LogicalSize::new(width.max(1.0), height.max(1.0)),
            )
            .map_err(|e| e.to_string())?;
        return Ok(());
    }
    let child = app.get_webview(&label).ok_or("Source tab is closed")?;
    if child.window().label() != webview.window().label() {
        return Err("Invalid source WebView window".into());
    }
    if let Action::Attach { url } | Action::Navigate { url } = &action {
        if !matches!(url.scheme(), "http" | "https") || url.host().is_none() {
            return Err("Only HTTP and HTTPS references are supported".into());
        }
    }
    #[cfg(windows)]
    {
        let (tx, mut rx) = tauri::async_runtime::channel(1);
        child
            .with_webview(move |platform| {
                // WebView2's controller and event handlers run on the UI thread.
                let result = windows::dispatch(platform, app, label, action);
                let _ = tx.try_send(result.map_err(|error| error.to_string()));
            })
            .map_err(|error| error.to_string())?;
        rx.recv()
            .await
            .ok_or_else(|| "Source WebView is unavailable".to_string())?
    }
    #[cfg(not(windows))]
    {
        let _ = action;
        Err("Native source navigation requires Windows WebView2".into())
    }
}

#[cfg(windows)]
mod windows {
    use super::Action;
    use tauri::{webview::PlatformWebview, AppHandle, Emitter};
    use webview2_com::Microsoft::Web::WebView2::Win32::ICoreWebView2;
    use webview2_com::{
        take_pwstr, CoTaskMemPWSTR, DocumentTitleChangedEventHandler, HistoryChangedEventHandler,
        NavigationCompletedEventHandler, NavigationStartingEventHandler, SourceChangedEventHandler,
    };
    use windows_core::{BOOL, PWSTR};

    #[derive(serde::Serialize, Clone)]
    #[serde(rename_all = "camelCase")]
    struct Snapshot<'a> {
        label: &'a str,
        url: String,
        title: String,
        can_go_back: bool,
        can_go_forward: bool,
    }

    fn publish(app: &AppHandle, label: &str, view: &ICoreWebView2) {
        let (mut url, mut title) = (PWSTR::null(), PWSTR::null());
        let (mut back, mut forward) = (BOOL(0), BOOL(0));
        // The event sender is valid on the UI thread; each output points to initialized storage.
        unsafe {
            let _ = view.Source(&mut url);
            let _ = view.DocumentTitle(&mut title);
            let _ = view.CanGoBack(&mut back);
            let _ = view.CanGoForward(&mut forward);
        }
        let _ = app.emit_to(
            "main",
            "source-reader-state",
            Snapshot {
                label,
                url: take_pwstr(url),
                title: take_pwstr(title),
                can_go_back: back.as_bool(),
                can_go_forward: forward.as_bool(),
            },
        );
    }

    fn report(app: &AppHandle, label: &str, status: &str, url: Option<String>) {
        let _ = app.emit_to(
            "main",
            "source-reader-load",
            serde_json::json!({ "label": label, "status": status, "url": url }),
        );
    }

    pub fn dispatch(
        platform: PlatformWebview,
        app: AppHandle,
        label: String,
        action: Action,
    ) -> windows_core::Result<()> {
        // Called by with_webview on the controller's UI thread. The registrations
        // retain their callbacks, and Navigate receives a live, null-terminated string.
        unsafe {
            let view = platform.controller().CoreWebView2()?;
            if let Action::Attach { .. } = &action {
                // The callbacks use the event sender, not a retained WebView reference.
                macro_rules! observe {
                    ($register:ident, $handler:ident) => {{
                        let (app, label) = (app.clone(), label.clone());
                        view.$register(
                            &$handler::create(Box::new(move |sender, _| {
                                if let Some(sender) = sender {
                                    publish(&app, &label, &sender);
                                }
                                Ok(())
                            })),
                            &mut 0,
                        )?;
                    }};
                }
                observe!(add_SourceChanged, SourceChangedEventHandler);
                observe!(add_DocumentTitleChanged, DocumentTitleChangedEventHandler);
                observe!(add_HistoryChanged, HistoryChangedEventHandler);
                let (host, id) = (app.clone(), label.clone());
                view.add_NavigationStarting(
                    &NavigationStartingEventHandler::create(Box::new(move |_, args| {
                        if let Some(args) = args {
                            let mut uri = PWSTR::null();
                            args.Uri(&mut uri)?;
                            report(&host, &id, "loading", Some(take_pwstr(uri)));
                        }
                        Ok(())
                    })),
                    &mut 0,
                )?;
                let (host, id) = (app.clone(), label.clone());
                view.add_NavigationCompleted(
                    &NavigationCompletedEventHandler::create(Box::new(move |_, args| {
                        if let Some(args) = args {
                            let mut success = BOOL(0);
                            args.IsSuccess(&mut success)?;
                            report(
                                &host,
                                &id,
                                if success.as_bool() { "ready" } else { "failed" },
                                None,
                            );
                        }
                        Ok(())
                    })),
                    &mut 0,
                )?;
            }
            match action {
                Action::Attach { url } | Action::Navigate { url } => {
                    view.Navigate(*CoTaskMemPWSTR::from(url.as_str()).as_ref().as_pcwstr())
                }
                Action::Create { .. } => unreachable!("creation is handled before dispatch"),
                Action::Back => view.GoBack(),
                Action::Forward => view.GoForward(),
                Action::Reload => view.Reload(),
            }
        }
    }
}
