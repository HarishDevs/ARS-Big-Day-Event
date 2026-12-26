# Database

The model is `packages/database/prisma/schema.prisma`. MySQL 8.0.16 or later, or MariaDB 10.2.1 or later, is required: older versions ignore CHECK constraints.

- Times are UTC. Quantities are whole numbers.
- Mobile numbers are stored as a keyed hash for lookup, an encrypted copy, and the last four digits for lists.
- `inventory_transactions` is the stock ledger. Rows are only ever added.
- Change stock totals only in the same transaction as a ledger row.
- Transactional records are never deleted; foreign keys refuse it.

## Changing the schema

1. Edit `schema.prisma`.
2. From `packages/database`, run `npx prisma migrate dev --name <change>` against the local database.
3. Check the SQL, then commit it. Never edit a migration that has been applied.

Servers use `node run.cjs setup`, which applies only pending migrations and does not need the Prisma command line. It keeps Prisma's own table, so both agree.
