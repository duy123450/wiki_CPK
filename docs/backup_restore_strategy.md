# Backup and Restore Strategy

## What the repository provides

`server/scripts/backup.sh` is a local Bash utility, not a scheduled or production backup service. It:

- Runs `mongodump` against `MONGO_URI`, defaulting to `mongodb://localhost:27017/wiki_cpk`, and writes a gzipped archive under `/var/backups/wiki_cpk`.
- Runs `redis-cli BGSAVE` against `REDIS_HOST`/`REDIS_PORT` (default `localhost:6379`).
- Deletes MongoDB archive files older than seven days from its backup directory.

The script does **not** copy the Redis RDB file to the backup directory, wait for the asynchronous `BGSAVE` to finish, or provide a Redis restore command. It does not configure MongoDB Atlas snapshots, a schedule, off-site storage, or a production retention policy. Those require separate operational configuration and verification.

The application uses Redis for access/refresh-token revocation keys, OAuth sessions, caches, and the online-user counter. These data have different recovery implications; an RDB snapshot is not a substitute for application-level recovery planning. The perimeter strike registry is process-local memory and is not included in a Redis snapshot.

## Creating a local MongoDB archive

From a Bash-compatible shell, configure the URI for the database to back up and run:

```bash
cd server
MONGO_URI="mongodb://localhost:27017/wiki_cpk" bash scripts/backup.sh
```

The backup script also triggers Redis `BGSAVE`; it does not save a separate Redis archive. The MongoDB archive path printed by the script is under `/var/backups/wiki_cpk`.

## Restoring MongoDB

Use the archive path and destination URI appropriate for the target environment:

```bash
mongorestore --uri="mongodb://localhost:27017/wiki_cpk" --archive="/path/to/mongo_backup.archive" --gzip
```

This command writes the archive into the selected database and may encounter existing-document conflicts. Confirm the target and follow the database operator's change/restore procedure before running it. No automated restore script is provided.

## Restoring Redis

No Redis archive is produced by `backup.sh`, so it cannot be used by itself to restore Redis. If operations independently retain a completed RDB snapshot, restore it using the procedure appropriate to that Redis deployment and its configured data directory. The repository does not specify that directory, snapshot transfer, Redis persistence policy, or an automated restore procedure.

## Deployment and Disaster Recovery

The source tree does not establish that production uses MongoDB Atlas, Render, or any particular Redis service. The tracked client Vercel rewrite identifies a configured backend URL, but it does not document database backups. If managed database snapshots are enabled in the deployment, verify their schedule, retention, access, and restore procedure with the provider.

Before a recovery, identify the database and Redis endpoints from the deployment's protected configuration, restore MongoDB to the intended target, and verify application behavior. Assess Redis revocation/session state separately: losing revocation keys may change the validity of previously revoked tokens, while restoring stale session/cache state can reintroduce expired application state. No recovery-time objective or recovery-point objective has been defined in tracked source.

## Known Limitations

- The script is Bash-specific and uses `/var/backups/wiki_cpk`; it is not directly runnable in native Windows PowerShell.
- `MONGO_URI` must point to the intended database; the script's local default is not necessarily the application's configured database.
- Redis `BGSAVE` is asynchronous, and the script neither waits for completion nor copies the resulting file.
- Retention applies only to `*.archive` files in the local backup directory.
- Backup integrity, encryption, off-site replication, and restore testing are not implemented or verified by this repository.
