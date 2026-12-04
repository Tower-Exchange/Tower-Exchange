-- Loan-health notices from Circle Borrow Kit (morpho.healthBandCrossed),
-- received by POST /api/webhooks/circle/borrow.
--
-- Circle delivers a notice at least once, so event_id (stable across repeat
-- deliveries of one crossing) is the idempotency key. A notice is unsigned for
-- a permissionless receiver, so the API reads the loan back from Circle first:
-- confirmed_band and health_factor are what Circle reported at that moment,
-- while notified_band is only what the request claimed.
--
-- Service-role only: rows tie wallet addresses to loan risk.

CREATE TABLE IF NOT EXISTS loan_health_alerts (
  event_id UUID PRIMARY KEY,
  loan_id UUID NOT NULL,
  wallet_address TEXT NOT NULL,
  chain TEXT NOT NULL,
  notified_band TEXT NOT NULL CHECK (notified_band IN (
    'SAFE', 'WARN', 'URGENT', 'IMMINENT', 'LIQUIDATABLE'
  )),
  previous_band TEXT CHECK (previous_band IN (
    'SAFE', 'WARN', 'URGENT', 'IMMINENT', 'LIQUIDATABLE'
  )),
  confirmed_band TEXT CHECK (confirmed_band IN (
    'SAFE', 'WARN', 'URGENT', 'IMMINENT', 'LIQUIDATABLE'
  )),
  health_factor NUMERIC,
  source_block_number BIGINT,
  -- Set once a notification (Telegram, email, ...) has gone out for this row.
  notified_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_loan_health_alerts_loan_created
  ON loan_health_alerts (loan_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_loan_health_alerts_wallet_created
  ON loan_health_alerts (wallet_address, created_at DESC);

ALTER TABLE loan_health_alerts ENABLE ROW LEVEL SECURITY;
ALTER TABLE loan_health_alerts FORCE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE loan_health_alerts FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE loan_health_alerts TO service_role;

COMMENT ON TABLE loan_health_alerts IS
  'Server-only ledger of Circle Borrow Kit loan-health notices, confirmed against Circle before storage.';
