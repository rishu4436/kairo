CREATE TABLE IF NOT EXISTS demo_accounts (
  id uuid PRIMARY KEY,
  token_hash bytea NOT NULL UNIQUE,
  epoch integer NOT NULL DEFAULT 1 CHECK (epoch > 0),
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);

CREATE TABLE IF NOT EXISTS demo_balances (
  account_id uuid NOT NULL REFERENCES demo_accounts(id),
  epoch integer NOT NULL CHECK (epoch > 0),
  mint text NOT NULL,
  amount numeric(38,0) NOT NULL CHECK (amount >= 0),
  PRIMARY KEY (account_id, epoch, mint)
);

CREATE TABLE IF NOT EXISTS demo_quotes (
  id uuid PRIMARY KEY,
  account_id uuid NOT NULL REFERENCES demo_accounts(id),
  epoch integer NOT NULL CHECK (epoch > 0),
  details jsonb NOT NULL,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX IF NOT EXISTS demo_quotes_owner_idx ON demo_quotes(account_id, epoch);

-- Records contain only virtual receipts. No live transaction identifier is accepted.
CREATE TABLE IF NOT EXISTS demo_events (
  sequence bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  id uuid NOT NULL UNIQUE,
  account_id uuid NOT NULL REFERENCES demo_accounts(id),
  epoch integer NOT NULL CHECK (epoch > 0),
  command_key text NOT NULL,
  fingerprint text NOT NULL,
  quote_id uuid UNIQUE REFERENCES demo_quotes(id),
  receipt jsonb NOT NULL,
  UNIQUE (account_id, command_key)
);
CREATE INDEX IF NOT EXISTS demo_events_history_idx ON demo_events(account_id, epoch, sequence DESC);

CREATE TABLE IF NOT EXISTS demo_entries (
  event_id uuid NOT NULL REFERENCES demo_events(id),
  mint text NOT NULL,
  delta numeric(38,0) NOT NULL CHECK (delta <> 0),
  balance_after numeric(38,0) NOT NULL CHECK (balance_after >= 0),
  PRIMARY KEY (event_id, mint)
);
