CREATE TABLE auctions.message_outbox (
    id uuid PRIMARY KEY,
    exchange text NOT NULL,
    envelope jsonb NOT NULL,
    available_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    lease_id uuid,
    lease_until timestamptz,
    attempts integer NOT NULL DEFAULT 0,
    published_at timestamptz,
    quarantined_at timestamptz,
    last_error text
);

CREATE INDEX message_outbox_ready ON auctions.message_outbox (available_at, id)
    WHERE published_at IS NULL AND quarantined_at IS NULL;

CREATE TABLE auctions.message_inbox (
    consumer text NOT NULL,
    id uuid NOT NULL,
    envelope jsonb NOT NULL,
    available_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    attempts integer NOT NULL DEFAULT 0,
    processed_at timestamptz,
    quarantined_at timestamptz,
    last_error text,
    PRIMARY KEY (consumer, id)
);

CREATE INDEX message_inbox_ready ON auctions.message_inbox (consumer, available_at, id)
    WHERE processed_at IS NULL AND quarantined_at IS NULL;

GRANT SELECT, INSERT ON auctions.message_outbox, auctions.message_inbox TO auctions_app;
GRANT UPDATE (available_at, lease_id, lease_until, attempts, published_at, quarantined_at, last_error)
    ON auctions.message_outbox TO auctions_app;
GRANT UPDATE (available_at, attempts, processed_at, quarantined_at, last_error)
    ON auctions.message_inbox TO auctions_app;
