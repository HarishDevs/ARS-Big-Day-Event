# Backup and restore

**Not solved yet for production** (question Q13). GoDaddy Node.js Hosting has no command line and no cron, and the pages we could read do not say whether it backs up its MySQL database or lets us download a copy. Settle this before the first real campaign.

## What must be kept

| What | Where it is |
|---|---|
| Database, with the pictures in it | The managed MySQL database of the API app |
| `MOBILE_HASH_KEY` and `MOBILE_ENCRYPTION_KEY` | The settings of the API app. Keep a copy in a password manager. Without them nobody can read the mobile numbers, and customers could take part twice |

A backup holds customers' names and encrypted numbers. Keep it private, and apart from the keys.

## To find out

1. On the database page of the API app: is there a backup, restore, export or download?
2. Ask GoDaddy support: "Is the managed MySQL database of Node.js Hosting backed up? How often, for how long, and how do we restore it?"

If the answer is no, the app needs a backup of its own. That has to be decided first, because a copy of all customer data would leave the server.

## Known dangers

- If the hosting plan is fully cancelled, GoDaddy keeps apps and databases for 30 days and then deletes them.
- Preview and live share one database, so a mistake in the preview is a mistake in the live data.

The earlier backup commands for a server with cron are in Git, commit `a9a58f2`. They were tested with MySQL 8.0 and MariaDB 10.6.
