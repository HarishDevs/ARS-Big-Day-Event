# Backup and restore

Three things are needed to bring everything back. Losing any one of them loses data.

| What | Where |
|---|---|
| Database | `bigday-<date>-database.sql.gz` in `BACKUP_DIR` |
| Pictures | `bigday-<date>-pictures.tar.gz` in `BACKUP_DIR` |
| The two keys in `.env` | **Not in the backups, on purpose.** Keep them somewhere safe, such as a password manager. Without them nobody can read the mobile numbers, and customers could take part twice |

## Making backups

`node run.cjs backup` in the `bigday-api` folder saves both files and keeps the newest 14 of each. Cron runs it every night. An incomplete copy is thrown away and reported as an error, never kept.

**Copy the newest files to another place at least once a week, and daily during a campaign.** Backups on the same server are lost together with it. They contain customers' names and encrypted numbers, so keep them private.

If the log says the backup programs are not available on the server, use Backup in cPanel instead: the database, and the `bigday-data` folder.

## Restoring

Restoring never overwrites: it refuses a database that has anything in it.

1. Stop the API in Setup Node.js App.
2. Make a new, empty database in cPanel and give the user access.
3. In `.env`, change `DATABASE_URL` to the new database. `MOBILE_HASH_KEY` and `MOBILE_ENCRYPTION_KEY` must be those from when the backup was made.
4. Run this in `bigday-api`. Our account has no Terminal, so use one cron job for a few minutes ahead, written as in [GODADDY.md](GODADDY.md), section 6, with `&&` between the three commands. Delete the job afterwards. `--pictures` is only needed if the pictures are lost too.

   ```sh
   node run.cjs restore --database /home/USER/bigday-data/backups/bigday-<date>-database.sql.gz --pictures /home/USER/bigday-data/backups/bigday-<date>-pictures.tar.gz
   node run.cjs setup
   node run.cjs check
   ```

5. Start the API, sign in, and press "Check records" on the Stock page.

What happened after the backup is gone. Customers from that time could take part again, and gifts given then show as in stock: count the stock.

## Practise it

Restore into the staging database once before going live, and again now and then. A backup that has never been restored is only a hope.

Tested on 2026-12-25 in a Linux container with MariaDB 10.6: all 35 tables, the 13 database rules and the pictures came back identical. Tested the same day with MySQL 8.0.46 and its own programs: again all 35 tables, the database rules and the pictures were identical. Not tested on GoDaddy.
