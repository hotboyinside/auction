CREATE TABLE auctions.uploads (
    id uuid PRIMARY KEY,
    account_id uuid NOT NULL REFERENCES auctions.accounts (id),
    purpose text NOT NULL CHECK (purpose IN ('listing_photo')),
    content_type text NOT NULL CHECK (content_type IN ('image/jpeg', 'image/png', 'image/webp')),
    byte_size integer NOT NULL CHECK (byte_size > 0),
    content_sha256 text NOT NULL CHECK (content_sha256 ~ '^[0-9a-f]{64}$'),
    status text NOT NULL DEFAULT 'processing' CHECK (status IN ('processing', 'ready')),
    created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    expires_at timestamptz NOT NULL DEFAULT (clock_timestamp() + interval '24 hours'),
    CHECK (expires_at > created_at)
);

CREATE INDEX uploads_account ON auctions.uploads (account_id);

GRANT SELECT, INSERT ON auctions.uploads TO auctions_app;
GRANT UPDATE (status) ON auctions.uploads TO auctions_app;
