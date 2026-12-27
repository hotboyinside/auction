CREATE TABLE auctions.pickup_points (
    id uuid PRIMARY KEY,
    city_id uuid NOT NULL REFERENCES auctions.shipping_cities (id),
    address text NOT NULL CHECK (char_length(address) BETWEEN 1 AND 300 AND btrim(address) <> ''),
    is_active boolean NOT NULL DEFAULT true
);

CREATE INDEX pickup_points_city ON auctions.pickup_points (city_id, id);

-- Адрес и условия остаются в котировке даже после изменения справочника.
CREATE TABLE auctions.delivery_quotes (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    buyer_id uuid NOT NULL REFERENCES auctions.accounts (id),
    lot_id uuid NOT NULL REFERENCES auctions.lots (id),
    pickup_point_id uuid NOT NULL REFERENCES auctions.pickup_points (id),
    city_id uuid NOT NULL,
    city text NOT NULL CHECK (char_length(city) BETWEEN 1 AND 100),
    address text NOT NULL CHECK (char_length(address) BETWEEN 1 AND 300),
    price_minor bigint NOT NULL CHECK (price_minor BETWEEN 0 AND 9007199254740991),
    estimated_days smallint NOT NULL CHECK (estimated_days BETWEEN 1 AND 120),
    created_at timestamptz(3) NOT NULL DEFAULT date_trunc('milliseconds', statement_timestamp()),
    expires_at timestamptz(3) NOT NULL,
    locked_at timestamptz(3),
    CHECK (locked_at IS NULL OR (locked_at >= created_at AND locked_at < expires_at))
);

CREATE UNIQUE INDEX delivery_quotes_locked ON auctions.delivery_quotes (buyer_id, lot_id)
    WHERE locked_at IS NOT NULL;
CREATE INDEX delivery_quotes_buyer ON auctions.delivery_quotes (buyer_id);
CREATE INDEX delivery_quotes_lot ON auctions.delivery_quotes (lot_id);
CREATE INDEX delivery_quotes_point ON auctions.delivery_quotes (pickup_point_id);

GRANT SELECT ON auctions.pickup_points, auctions.delivery_quotes TO auctions_app;
GRANT INSERT (buyer_id, lot_id, pickup_point_id, city_id, city, address, price_minor, estimated_days, expires_at),
    UPDATE (locked_at) ON auctions.delivery_quotes TO auctions_app;
