# Optional usage totals

Desktop builds with telemetry share usage totals by default. To stop sharing, turn off **Settings → Privacy → Share anonymous usage totals**. Sage keeps any previous choice to turn it off.

Usage reporting is separate from model-provider traffic. The desktop app uses the [Sage collector](https://sage-telemetry.samuraismash.workers.dev/v1/metrics). The browser preview does not report usage.

- **Active study time:** Sage samples the focused study workspace after recent input. It stops counting after five minutes without input. Time is approximate. It can miss time spent in a separate window or reading without input.
- **Completed lessons:** Sage counts a saved lesson the first time all its topics reach short-term mastery and finish. Skipping a topic, reopening a finished lesson, or loading older data does not add to the count.
- Sage sends only two integers: elapsed seconds and a completion count. It reports after five active minutes, on lesson completion, or when the window is hidden or closed. It sends no cookies, account or device IDs, titles, paths, chats, or files. It does not persist a queue or retry uncertain deliveries. This can undercount short or offline sessions.
- Turning the switch off stops reporting, discards unsent time, and cancels pending requests where possible. Reports already accepted cannot be removed from the combined totals.
- Like any HTTPS service, Cloudflare processes network metadata such as an IP address to deliver requests. The Worker does not read or store it, and Worker logs are disabled.

## Deploy the collector

Use a Cloudflare Worker with a separate D1 database. The database stores one row containing total seconds and total completed lessons. Divide total seconds by 3,600 for hours. No per-user or per-report records are stored.

1. Install Wrangler and sign in to the intended Cloudflare account.
2. From `apps/telemetry`, copy `wrangler.example.toml` to `wrangler.toml`.
3. Run `wrangler d1 create sage-telemetry`. Put its database ID in the local configuration.
4. Run `wrangler d1 execute sage-telemetry --remote --file schema.sql` to initialize the totals.
5. Set `workers_dev = true` in your local config to use a non-personal `workers.dev` hostname. Alternatively, attach a dedicated HTTPS custom domain. Keep Worker logging, Logpush, preview URLs, and unnecessary Cloudflare logging disabled.
6. Keep the Worker rate limit enabled before distributing the app. It limits POST requests to approximately 120 per minute at each Cloudflare location. It uses one shared key, not IP or device identifiers. Use the zone's normal abuse controls and set usage alerts.
7. Run `wrangler deploy`. Check `GET /v1/metrics` on the new host; both totals must start at zero.
8. To build against a different collector, set `VITE_SAGE_TELEMETRY_URL` to its HTTPS `/v1/metrics` URL. Set it to an empty string to build without reporting. Do not put keys in this variable.

The POST endpoint is intentionally unauthenticated. Rate limits reduce abuse but cannot prove that a report came from Sage. Treat the totals as estimates, not as billing data or unique user counts.
