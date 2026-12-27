\set ON_ERROR_STOP on
INSERT INTO auctions.shipping_cities (id, name) VALUES
    ('60000000-0000-4000-8000-000000000001', 'Москва'),
    ('60000000-0000-4000-8000-000000000002', 'Казань')
ON CONFLICT (id) DO NOTHING;

-- Тестовые ПВЗ без привязки к перевозчику. Тарифы задаёт опубликованный лот.
INSERT INTO auctions.pickup_points (id, city_id, address) VALUES
    ('62000000-0000-4000-8000-000000000001', '60000000-0000-4000-8000-000000000001', 'Тестовая улица, 1'),
    ('62000000-0000-4000-8000-000000000002', '60000000-0000-4000-8000-000000000001', 'Тестовая улица, 2'),
    ('62000000-0000-4000-8000-000000000003', '60000000-0000-4000-8000-000000000002', 'Тестовый переулок, 3')
ON CONFLICT (id) DO NOTHING;

INSERT INTO auctions.categories (id, name) VALUES
    ('61000000-0000-4000-8000-000000000001', 'Коллекционные вещи'),
    ('61000000-0000-4000-8000-000000000002', 'Антиквариат')
ON CONFLICT (id) DO NOTHING;

CREATE SCHEMA IF NOT EXISTS foundation;
CREATE TABLE IF NOT EXISTS foundation.auction_snapshot (
    id uuid PRIMARY KEY,
    version integer NOT NULL CHECK (version > 0),
    current_price_minor integer NOT NULL CHECK (current_price_minor >= 0),
    next_bid_minor integer NOT NULL CHECK (next_bid_minor > current_price_minor),
    ends_at timestamptz NOT NULL,
    hard_ends_at timestamptz NOT NULL CHECK (hard_ends_at >= ends_at)
);
GRANT USAGE ON SCHEMA foundation TO auctions_app;
GRANT SELECT ON foundation.auction_snapshot TO auctions_app;
INSERT INTO foundation.auction_snapshot VALUES (
    '50000000-0000-4000-8000-000000000001', 1, 420000, 440000,
    clock_timestamp() + interval '90 seconds',
    clock_timestamp() + interval '5 minutes'
) ON CONFLICT (id) DO NOTHING;
