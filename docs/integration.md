# Frappe integration

## Development backend

The console is served under `/console/`. Requests use same-origin `/api/` URLs. During development, `REHAB_API_TARGET` sets the proxied Frappe origin, with `http://127.0.0.1:8001` as the default.

Use a compatible Rehab deployment for authenticated business workflows. A plain Frappe installation provides native login and logout. The Rehab application supplies session and navigation endpoints and the clinical, scheduling, and billing methods called by `src/pages/Application`.

| Endpoint | Purpose |
| --- | --- |
| `POST /api/method/login` | Native Frappe sign-in and verification |
| `GET /api/method/rehab.frontend_auth.get_session` | Current System User and CSRF token |
| `GET /api/method/rehab.frontend_auth.get_apps` | Applications allowed by the current session |
| `GET /api/method/rehab.personnel_directory.get_console_application` | Authorized Rehab modules and menu items |
| `GET /api/method/rehab.frontend_auth.get_application` | Authorized modules and menu items for other applications |
| `POST /api/method/logout` | Native Frappe sign-out |

Frappe owns the session cookie. Client writes send the CSRF token from the active session. The development proxy rewrites the cookie for local HTTP. Production should forward the native cookie unchanged and use HTTPS.

## Publish the frontend

Use a clean checkout of the frontend commit. The release package contains an entry page, its assets and a manifest with the frontend commit and file checksums.

```bash
npm ci
npm run package:release -- .temp/release
```

Copy the package to the frontend server. Use Python 3.11 or later to publish it. Give the deployment account write access to `/srv/rehab-console` and the Nginx worker read access.

```bash
python3 deploy/publish.py --package /path/to/release
```

Include [the Nginx configuration](../deploy/nginx-console.conf) inside the public HTTPS server block for the console. The production gateway serves `/console/` from `/srv/rehab-console/current`. It serves versioned assets from `/console-assets/<commit>/`. Route `/api/`, `/desk`, `/assets/`, `/files/`, `/private/files/` and `/socket.io` to the Frappe backend with its existing session and file access policies. Use the same public origin for both sets of routes so that Frappe session cookies, CSRF checks and embedded Desk pages work.

Publish frontend updates with the same command. The publisher validates the package and switches the entry page atomically. Each release keeps its own asset URLs, so open tabs can still load files from their release. Use `python3 deploy/publish.py --activate <commit>` to switch to an installed release.

For validation, use synthetic patient and billing data on an isolated site. Confirm that unauthenticated requests cannot read business records, and check one authorized and one unauthorized role for workflows you change.
