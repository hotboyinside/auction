CREATE TABLE auctions.email_challenges (
    id uuid PRIMARY KEY,
    guest_id uuid NOT NULL,
    request_key uuid NOT NULL,
    email text NOT NULL,
    client_scope text NOT NULL,
    return_to text,
    created_at timestamptz NOT NULL,
    expires_at timestamptz NOT NULL,
    resend_after timestamptz NOT NULL,
    code_digest text NOT NULL,
    UNIQUE (guest_id, request_key)
);

CREATE INDEX email_challenges_guest_time ON auctions.email_challenges (guest_id, created_at);
CREATE INDEX email_challenges_email_time ON auctions.email_challenges (email, created_at);
CREATE INDEX email_challenges_client_time ON auctions.email_challenges (client_scope, created_at);

CREATE TABLE auctions.email_challenge_outbox (
    challenge_id uuid PRIMARY KEY REFERENCES auctions.email_challenges (id),
    encrypted_code text NOT NULL
);

GRANT SELECT, INSERT ON auctions.email_challenges, auctions.email_challenge_outbox TO auctions_app;
