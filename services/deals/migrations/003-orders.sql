CREATE TABLE deals.orders (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    outcome_id uuid NOT NULL UNIQUE,
    lot_id uuid NOT NULL UNIQUE,
    auction_id uuid NOT NULL,
    buyer_id uuid NOT NULL,
    seller_id uuid NOT NULL,
    seller_account_id uuid NOT NULL,
    title text NOT NULL,
    contents text NOT NULL,
    lot_price_minor bigint NOT NULL CHECK (lot_price_minor BETWEEN 1 AND 9007199254740991),
    delivery_quote_id uuid NOT NULL,
    delivery_point jsonb NOT NULL,
    delivery_minor bigint NOT NULL CHECK (delivery_minor BETWEEN 0 AND 9007199254740991),
    total_minor bigint NOT NULL CHECK (total_minor BETWEEN 0 AND 9007199254740991),
    currency text NOT NULL CHECK (currency = 'RUB'),
    finalized_at timestamptz NOT NULL,
    pay_by timestamptz NOT NULL CHECK (pay_by = finalized_at + interval '72 hours'),
    status text NOT NULL DEFAULT 'awaiting_payment' CHECK (status = 'awaiting_payment'),
    payment_status text NOT NULL DEFAULT 'unpaid' CHECK (payment_status = 'unpaid'),
    fulfillment_contact jsonb,
    version integer NOT NULL DEFAULT 1 CHECK (version > 0),
    CHECK (buyer_id <> seller_account_id),
    CHECK (total_minor = lot_price_minor + delivery_minor)
);

CREATE INDEX orders_buyer_page ON deals.orders (buyer_id, finalized_at DESC, id DESC);
CREATE INDEX orders_seller_page ON deals.orders (seller_account_id, finalized_at DESC, id DESC);

GRANT SELECT, INSERT ON deals.orders TO deals_app;
GRANT UPDATE (fulfillment_contact, version) ON deals.orders TO deals_app;
