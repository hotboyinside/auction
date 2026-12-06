\set ON_ERROR_STOP on
BEGIN;
UPDATE foundation.auction_snapshot
SET version = version + 1,
    current_price_minor = next_bid_minor,
    next_bid_minor = next_bid_minor + 20000,
    ends_at = clock_timestamp() + interval '90 seconds',
    hard_ends_at = clock_timestamp() + interval '5 minutes'
WHERE id = '50000000-0000-4000-8000-000000000001';
SELECT pg_notify('foundation_auction', '50000000-0000-4000-8000-000000000001');
COMMIT;
