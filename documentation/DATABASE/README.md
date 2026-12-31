# Database

The model is `packages/database/prisma/schema.prisma`. MySQL 8.0.16 or later, or MariaDB 10.2.1 or later, is required: older versions ignore CHECK constraints.

- Times are UTC. Quantities are whole numbers.
- Mobile numbers are stored as a keyed hash for lookup, an encrypted copy, and the last four digits, for the audit log.
- `inventory_transactions` is the stock ledger. Rows are only ever added, and go only when their campaign, dealer or gift is deleted.
- Change stock totals only in the same transaction as a ledger row.
- `gift_distributions` and `stock_returns` are never changed except to mark them as undone. Their ledger rows point to them.
- Foreign keys refuse to delete a record that others point to. Only `apps/api/src/deleting/`, for Super Admins, removes a record with everything below it (D32).
- `audit_logs` is never deleted. `actor_name` and `dealer_name` are filled when that user or dealer is deleted.

## Changing the schema

1. Edit `schema.prisma`.
2. From `packages/database`, run `npx prisma migrate dev --name <change>` against the local database.
3. Check the SQL, then commit it. Never edit a migration that has been applied.

On the host the API applies pending migrations when it starts, without the Prisma command line. A migration may only add: preview and live share one database. It keeps Prisma's own table, so both agree.
