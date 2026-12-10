CREATE TABLE IF NOT EXISTS demo_watchlist (
  account_id uuid NOT NULL REFERENCES demo_accounts(id) ON DELETE CASCADE,
  asset text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (account_id, asset)
);
CREATE TABLE IF NOT EXISTS demo_price_rules (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id uuid NOT NULL REFERENCES demo_accounts(id) ON DELETE CASCADE,
  epoch integer NOT NULL,
  asset text NOT NULL,
  direction text NOT NULL CHECK (direction IN ('above', 'below')),
  threshold numeric NOT NULL CHECK (threshold > 0),
  last_price numeric,
  last_as_of timestamptz,
  UNIQUE (account_id, epoch, asset, direction, threshold)
);
CREATE INDEX IF NOT EXISTS demo_price_rules_asset ON demo_price_rules(asset);
CREATE TABLE IF NOT EXISTS demo_price_notifications (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  account_id uuid NOT NULL REFERENCES demo_accounts(id) ON DELETE CASCADE,
  epoch integer NOT NULL,
  rule_id uuid NOT NULL,
  asset text NOT NULL,
  direction text NOT NULL,
  threshold numeric NOT NULL,
  previous_price numeric NOT NULL,
  price numeric NOT NULL,
  as_of timestamptz NOT NULL,
  read_at timestamptz,
  UNIQUE (rule_id, as_of)
);
CREATE INDEX IF NOT EXISTS demo_price_notifications_owner ON demo_price_notifications(account_id, epoch, id DESC);
