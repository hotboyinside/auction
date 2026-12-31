ALTER TABLE auctions.accounts ADD COLUMN bidder_blocked_at timestamptz;

ALTER TABLE auctions.lots
    ADD COLUMN opened_at timestamptz(3),
    ADD COLUMN ends_at timestamptz(3),
    ADD COLUMN hard_ends_at timestamptz(3),
    ADD COLUMN finalized_at timestamptz(3),
    ADD COLUMN current_price_minor bigint CHECK (current_price_minor BETWEEN 0 AND 9007199254740991),
    ADD COLUMN leader_id uuid REFERENCES auctions.accounts (id),
    ADD CHECK (status NOT IN ('open', 'suspended')
        OR (opened_at IS NOT NULL AND ends_at IS NOT NULL AND hard_ends_at IS NOT NULL
            AND opened_at < ends_at AND ends_at <= hard_ends_at)),
    ADD CHECK ((leader_id IS NULL AND current_price_minor IS NULL)
        OR (leader_id IS NOT NULL AND current_price_minor IS NOT NULL
            AND current_price_minor <= 9007199254740991 - (details ->> 'bidStepMinor')::bigint));

CREATE UNIQUE INDEX lots_trading ON auctions.lots (auction_id)
    WHERE status IN ('open', 'suspended');
CREATE INDEX lots_leader ON auctions.lots (leader_id) WHERE leader_id IS NOT NULL;

-- Даже отклонённая заявка сохраняет исходный UUID котировки, в том числе несуществующей.
CREATE TABLE auctions.bid_requests (
    id uuid PRIMARY KEY,
    buyer_id uuid NOT NULL REFERENCES auctions.accounts (id),
    lot_id uuid NOT NULL REFERENCES auctions.lots (id),
    delivery_quote_id uuid NOT NULL,
    amount_minor bigint NOT NULL CHECK (amount_minor BETWEEN 0 AND 9007199254740991),
    decided_at timestamptz(3) NOT NULL,
    lot_version integer NOT NULL CHECK (lot_version > 0),
    rejection_code text CHECK (rejection_code IN (
        'AUCTION_PAUSED', 'LOT_NOT_OPEN', 'BID_DEADLINE_PASSED', 'SELLER_CANNOT_BID',
        'BIDDER_BLOCKED', 'DELIVERY_QUOTE_INVALID', 'PRICE_CHANGED'))
);

CREATE INDEX bids_buyer_lot ON auctions.bid_requests (buyer_id, lot_id);
CREATE INDEX bids_lot ON auctions.bid_requests (lot_id);
CREATE UNIQUE INDEX bids_accepted_version ON auctions.bid_requests (lot_id, lot_version)
    WHERE rejection_code IS NULL;

GRANT SELECT, INSERT ON auctions.bid_requests TO auctions_app;
GRANT UPDATE (current_price_minor, leader_id, ends_at) ON auctions.lots TO auctions_app;

-- PostgreSQL доставляет NOTIFY только после коммита. Снимок читает сам подписчик.
CREATE FUNCTION auctions.notify_public_version() RETURNS trigger
    LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
BEGIN
    PERFORM pg_notify('foundation_auction', NEW.id::text);
    RETURN NULL;
END;
$$;

CREATE TRIGGER auction_public_version
    AFTER UPDATE OF public_version ON auctions.auction_events
    FOR EACH ROW WHEN (OLD.public_version <> NEW.public_version)
    EXECUTE FUNCTION auctions.notify_public_version();
