# GoDaddy hosting check

**No longer used.** This was for cPanel. Decision D20 moved the project to GoDaddy's Node.js Hosting; see [GODADDY.md](GODADDY.md). The answers below may have been about that product.

| Check | Where in cPanel | Result |
|---|---|---|
| Is "Setup Node.js App" there? | Software | Yes (user, 2026-12-25) |
| Which Node.js versions? Needs 22.18 or later, or 24.11 or later | Setup Node.js App, version list | 22 or 24 is offered (user, 2026-12-25). Exact release not known |
| Can two apps be created? | Setup Node.js App | |
| Can environment variables be set? | Setup Node.js App | |
| Database server and version | phpMyAdmin, home page, "Database server" | MySQL, 8.0.16 or later (user, 2026-12-25). Exact version not given |
| Memory, process and entry process limits | Resource Usage, or Statistics on the main page | |
| Cron jobs, and the shortest interval allowed | Cron Jobs | Yes (user, 2026-12-25). Shortest interval not known |
| Is SSH or Terminal available? | Terminal, or SSH Access | No, neither (user, 2026-12-25). Commands run through cron instead |
| Can the four subdomains be created, with SSL? | Domains; SSL/TLS Status | Checked from outside on 2026-12-26: subdomains and SSL work. `bigday`, `bigday-staging` and `api-bigday-staging` exist with valid certificates; `api-bigday` is still to be made |
