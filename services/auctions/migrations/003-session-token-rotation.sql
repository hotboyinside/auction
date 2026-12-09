ALTER TABLE auctions.sessions
    ALTER COLUMN token_digest DROP NOT NULL;

CREATE TABLE auctions.session_tokens (
    id uuid PRIMARY KEY,
    session_id uuid NOT NULL REFERENCES auctions.sessions (id),
    access_digest text NOT NULL UNIQUE,
    refresh_digest text NOT NULL UNIQUE,
    access_expires_at timestamptz NOT NULL,
    rotated_at timestamptz,
    refresh_used_at timestamptz
);

CREATE UNIQUE INDEX session_tokens_current ON auctions.session_tokens (session_id)
    WHERE refresh_used_at IS NULL;

GRANT SELECT, INSERT ON auctions.session_tokens TO auctions_app;
GRANT UPDATE (refresh_used_at) ON auctions.session_tokens TO auctions_app;
