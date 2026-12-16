CREATE TABLE auctions.auction_events (
    id uuid PRIMARY KEY,
    version integer NOT NULL DEFAULT 1 CHECK (version > 0),
    details jsonb NOT NULL CHECK (jsonb_typeof(details) = 'object'),
    listing_versions jsonb NOT NULL CHECK (jsonb_typeof(listing_versions) = 'object'),
    created_at timestamptz(3) NOT NULL DEFAULT clock_timestamp(),
    created_by uuid NOT NULL REFERENCES auctions.accounts (id),
    updated_by uuid NOT NULL REFERENCES auctions.accounts (id),
    publication_id uuid UNIQUE,
    published_at timestamptz,
    published_by uuid REFERENCES auctions.accounts (id),
    status text NOT NULL DEFAULT 'draft' CHECK (status IN
        ('draft', 'scheduled', 'live', 'paused', 'completed', 'cancelled')),
    public_version integer NOT NULL DEFAULT 0 CHECK (public_version >= 0),
    CHECK ((status = 'draft' AND publication_id IS NULL AND published_at IS NULL
            AND published_by IS NULL AND public_version = 0)
        OR (status <> 'draft' AND publication_id IS NOT NULL AND published_at IS NOT NULL
            AND published_by IS NOT NULL AND public_version > 0))
);

CREATE INDEX auction_events_queue ON auctions.auction_events (created_at DESC, id DESC);
CREATE INDEX auction_events_creator ON auctions.auction_events (created_by);
CREATE INDEX auction_events_editor ON auctions.auction_events (updated_by);
CREATE INDEX auction_events_publisher ON auctions.auction_events (published_by);

CREATE TABLE auctions.lots (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    auction_id uuid NOT NULL REFERENCES auctions.auction_events (id),
    position smallint NOT NULL CHECK (position BETWEEN 1 AND 100),
    listing_id uuid NOT NULL REFERENCES auctions.listings (id),
    listing_version integer NOT NULL CHECK (listing_version > 0),
    seller_id uuid NOT NULL REFERENCES auctions.seller_profiles (id),
    details jsonb NOT NULL CHECK (jsonb_typeof(details) = 'object'),
    version integer NOT NULL DEFAULT 1 CHECK (version > 0),
    status text NOT NULL DEFAULT 'scheduled' CHECK (status IN
        ('scheduled', 'open', 'suspended', 'sold', 'unsold', 'cancelled')),
    UNIQUE (auction_id, position),
    UNIQUE (listing_id, id)
);

CREATE INDEX lots_seller ON auctions.lots (seller_id);
CREATE UNIQUE INDEX lots_active_listing ON auctions.lots (listing_id)
    WHERE status IN ('scheduled', 'open', 'suspended');

ALTER TABLE auctions.listings
    DROP CONSTRAINT listings_status_check,
    ADD CONSTRAINT listings_status_check CHECK (status IN
        ('draft', 'submitted', 'changes_requested', 'approved', 'rejected', 'assigned')),
    ADD COLUMN public_lot_id uuid,
    ADD FOREIGN KEY (id, public_lot_id) REFERENCES auctions.lots (listing_id, id),
    ADD CHECK ((status = 'assigned') = (public_lot_id IS NOT NULL));

CREATE TABLE auctions.lot_photos (
    lot_id uuid NOT NULL REFERENCES auctions.lots (id),
    upload_id uuid NOT NULL REFERENCES auctions.uploads (id),
    position smallint NOT NULL CHECK (position BETWEEN 1 AND 12),
    public_key text NOT NULL UNIQUE DEFAULT ('lot-photos/' || gen_random_uuid()),
    PRIMARY KEY (lot_id, position)
);

CREATE INDEX lot_photos_upload ON auctions.lot_photos (upload_id);

CREATE TABLE auctions.publication_notifications (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    auction_id uuid NOT NULL REFERENCES auctions.auction_events (id),
    account_id uuid NOT NULL REFERENCES auctions.accounts (id),
    UNIQUE (auction_id, account_id)
);

CREATE INDEX publication_notifications_recipient ON auctions.publication_notifications (account_id);

CREATE TABLE auctions.lot_withdrawals (
    id uuid PRIMARY KEY,
    lot_id uuid NOT NULL UNIQUE REFERENCES auctions.lots (id),
    editor_account_id uuid NOT NULL REFERENCES auctions.accounts (id),
    reason text NOT NULL CHECK (char_length(btrim(reason)) BETWEEN 1 AND 1000),
    public_reason text NOT NULL CHECK (char_length(btrim(public_reason)) BETWEEN 1 AND 600),
    recorded_at timestamptz NOT NULL DEFAULT clock_timestamp()
);

CREATE INDEX lot_withdrawals_editor ON auctions.lot_withdrawals (editor_account_id);

-- У приложения нет прав менять справочник. Удерживаем выбранные города до коммита публикации.
CREATE FUNCTION auctions.lock_publication_cities(ids uuid[]) RETURNS SETOF uuid
    LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, pg_temp
    AS $$
      SELECT id FROM auctions.shipping_cities WHERE id = ANY(ids) ORDER BY id FOR KEY SHARE
    $$;

REVOKE ALL ON FUNCTION auctions.lock_publication_cities(uuid[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION auctions.lock_publication_cities(uuid[]) TO auctions_app;
GRANT SELECT, INSERT ON auctions.auction_events, auctions.lots, auctions.lot_photos,
    auctions.publication_notifications, auctions.lot_withdrawals TO auctions_app;
GRANT UPDATE (details, listing_versions, version, updated_by, publication_id,
    published_at, published_by, status, public_version) ON auctions.auction_events TO auctions_app;
GRANT UPDATE (version, status) ON auctions.lots TO auctions_app;
GRANT UPDATE (public_lot_id) ON auctions.listings TO auctions_app;
