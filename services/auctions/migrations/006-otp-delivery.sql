ALTER TABLE auctions.email_challenge_outbox
    ADD COLUMN attempt_count integer NOT NULL DEFAULT 0,
    ADD COLUMN available_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    ADD COLUMN lease_id uuid,
    ADD COLUMN lease_until timestamptz,
    ADD COLUMN delivered_at timestamptz;

GRANT UPDATE (attempt_count, available_at, lease_id, lease_until, delivered_at)
    ON auctions.email_challenge_outbox TO auctions_app;

INSERT INTO auctions.message_outbox (id, exchange, envelope)
SELECT challenge.id, 'auction.email.otp', jsonb_build_object(
    'id', challenge.id,
    'type', 'otp.send',
    'version', 1,
    'occurredAt', to_char(challenge.created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
    'payload', jsonb_build_object('challengeId', challenge.id)
)
FROM auctions.email_challenge_outbox AS delivery
JOIN auctions.email_challenges AS challenge ON challenge.id = delivery.challenge_id
WHERE challenge.expires_at > clock_timestamp() AND challenge.session_id IS NULL
ON CONFLICT (id) DO NOTHING;
