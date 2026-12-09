CREATE TABLE auctions.idempotent_commands (
    actor_id text NOT NULL,
    operation text NOT NULL,
    target_id text NOT NULL,
    request_key uuid NOT NULL,
    body_digest text NOT NULL,
    result_ref text NOT NULL,
    created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    PRIMARY KEY (actor_id, operation, target_id, request_key)
);

GRANT SELECT, INSERT ON auctions.idempotent_commands TO auctions_app;
