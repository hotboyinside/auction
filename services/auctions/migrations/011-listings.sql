CREATE TABLE auctions.categories (
    id uuid PRIMARY KEY,
    name text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 100),
    parent_id uuid REFERENCES auctions.categories (id)
);

CREATE INDEX categories_parent ON auctions.categories (parent_id);

CREATE TABLE auctions.listings (
    id uuid PRIMARY KEY,
    seller_id uuid NOT NULL REFERENCES auctions.seller_profiles (id),
    category_id uuid NOT NULL REFERENCES auctions.categories (id),
    shipping_city_id uuid NOT NULL REFERENCES auctions.shipping_cities (id),
    details jsonb NOT NULL CHECK (jsonb_typeof(details) = 'object'),
    status text NOT NULL DEFAULT 'draft'
        CHECK (status IN ('draft', 'submitted', 'changes_requested', 'approved', 'rejected')),
    version integer NOT NULL DEFAULT 1 CHECK (version > 0),
    review_comment text CHECK (char_length(btrim(review_comment)) BETWEEN 1 AND 1000),
    created_at timestamptz(3) NOT NULL DEFAULT clock_timestamp()
);

CREATE INDEX listings_queue ON auctions.listings (created_at DESC, id DESC);
CREATE INDEX listings_seller_queue ON auctions.listings (seller_id, created_at DESC, id DESC);
CREATE INDEX listings_status_queue ON auctions.listings (status, created_at DESC, id DESC);
CREATE INDEX listings_category_queue ON auctions.listings (category_id, created_at DESC, id DESC);
CREATE INDEX listings_shipping_city ON auctions.listings (shipping_city_id);

CREATE TABLE auctions.listing_photos (
    listing_id uuid NOT NULL REFERENCES auctions.listings (id),
    upload_id uuid NOT NULL REFERENCES auctions.uploads (id),
    position smallint NOT NULL CHECK (position BETWEEN 1 AND 12),
    PRIMARY KEY (listing_id, upload_id),
    UNIQUE (listing_id, position)
);

CREATE INDEX listing_photos_upload ON auctions.listing_photos (upload_id);

CREATE TABLE auctions.listing_submissions (
    id uuid PRIMARY KEY,
    listing_id uuid NOT NULL REFERENCES auctions.listings (id),
    version integer NOT NULL CHECK (version > 1),
    details jsonb NOT NULL CHECK (jsonb_typeof(details) = 'object'),
    submitted_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    UNIQUE (listing_id, version)
);

CREATE TABLE auctions.listing_decisions (
    id uuid PRIMARY KEY,
    listing_id uuid NOT NULL,
    submitted_version integer NOT NULL,
    editor_account_id uuid NOT NULL REFERENCES auctions.accounts (id),
    decision text NOT NULL CHECK (decision IN ('approve', 'request_changes', 'reject')),
    reason text CHECK (char_length(btrim(reason)) BETWEEN 1 AND 1000),
    category_id uuid REFERENCES auctions.categories (id),
    recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    FOREIGN KEY (listing_id, submitted_version) REFERENCES auctions.listing_submissions (listing_id, version),
    UNIQUE (listing_id, submitted_version),
    CHECK (decision = 'approve' OR reason IS NOT NULL),
    CHECK ((decision = 'approve') = (category_id IS NOT NULL))
);

CREATE INDEX listing_decisions_editor ON auctions.listing_decisions (editor_account_id);
CREATE INDEX listing_decisions_category ON auctions.listing_decisions (category_id);

GRANT SELECT ON auctions.categories TO auctions_app;
GRANT SELECT, INSERT ON auctions.listings, auctions.listing_photos,
    auctions.listing_submissions, auctions.listing_decisions TO auctions_app;
GRANT UPDATE (category_id, shipping_city_id, details, status, version, review_comment)
    ON auctions.listings TO auctions_app;
GRANT DELETE ON auctions.listing_photos TO auctions_app;
