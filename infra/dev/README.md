# Local development services

From the project root, run `scripts/dev-services up`. Docker Compose starts PostgreSQL and Redis and binds their ports to the loopback interface. The script tests an authenticated PostgreSQL transaction with a fixed-precision amount and an authenticated Redis ping.

| Service | Connection |
| --- | --- |
| PostgreSQL | Database `kairo`, role `kairo`, TCP port `55432` |
| Redis | ACL user `default`, TCP port `56379`, AOF persistence and no automatic key eviction |

The script generates local development passwords in `$XDG_STATE_HOME/kairo/dev` (default `~/.local/state/kairo/dev`). The PostgreSQL and Redis password files are named `postgres-password` and `redis-password`. Keep them with the corresponding development volumes. An explicit `KAIRO_DEV_STATE` overrides the state directory.

Use `scripts/dev-services check` to retest both connections. Use `scripts/dev-services down` to stop the containers and retain the named volumes for the next start.
