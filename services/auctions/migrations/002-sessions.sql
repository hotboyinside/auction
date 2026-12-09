CREATE TABLE auctions.accounts (
    id uuid PRIMARY KEY,
    email text NOT NULL UNIQUE
);

CREATE TABLE auctions.sessions (
    id uuid PRIMARY KEY,
    account_id uuid NOT NULL REFERENCES auctions.accounts (id),
    token_digest text NOT NULL UNIQUE,
    expires_at timestamptz NOT NULL,
    revoked_at timestamptz
);

CREATE INDEX sessions_expiry ON auctions.sessions (expires_at);

ALTER TABLE auctions.email_challenges
    ADD COLUMN failed_attempts smallint NOT NULL DEFAULT 0 CHECK (failed_attempts >= 0),
    ADD COLUMN session_id uuid UNIQUE REFERENCES auctions.sessions (id);

GRANT SELECT, INSERT ON auctions.accounts, auctions.sessions TO auctions_app;
GRANT UPDATE (revoked_at) ON auctions.sessions TO auctions_app;
GRANT UPDATE (failed_attempts, session_id) ON auctions.email_challenges TO auctions_app;
