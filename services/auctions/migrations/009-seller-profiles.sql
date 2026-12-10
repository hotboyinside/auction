CREATE TABLE auctions.shipping_cities (
    id uuid PRIMARY KEY,
    name text NOT NULL
);

CREATE TABLE auctions.seller_profiles (
    id uuid PRIMARY KEY,
    account_id uuid NOT NULL UNIQUE REFERENCES auctions.accounts (id),
    display_name text NOT NULL CHECK (char_length(btrim(display_name)) BETWEEN 1 AND 100),
    phone text NOT NULL CHECK (char_length(btrim(phone)) BETWEEN 1 AND 40),
    shipping_city_id uuid NOT NULL REFERENCES auctions.shipping_cities (id),
    accepts_dispatch_terms boolean NOT NULL CHECK (accepts_dispatch_terms),
    status text NOT NULL DEFAULT 'pending_review'
        CHECK (status IN ('pending_review', 'changes_requested', 'approved', 'rejected')),
    version integer NOT NULL DEFAULT 1 CHECK (version > 0),
    review_comment text,
    created_at timestamptz(3) NOT NULL DEFAULT clock_timestamp()
);

CREATE INDEX seller_profiles_queue ON auctions.seller_profiles (created_at DESC, id DESC);
CREATE INDEX seller_profiles_status_queue ON auctions.seller_profiles (status, created_at DESC, id DESC);
CREATE INDEX seller_profiles_shipping_city ON auctions.seller_profiles (shipping_city_id);

CREATE TABLE auctions.seller_profile_decisions (
    id uuid PRIMARY KEY,
    seller_id uuid NOT NULL REFERENCES auctions.seller_profiles (id),
    editor_account_id uuid NOT NULL REFERENCES auctions.accounts (id),
    profile_version integer NOT NULL CHECK (profile_version > 0),
    decision text NOT NULL CHECK (decision IN ('approve', 'request_changes', 'reject')),
    reason text CHECK (char_length(btrim(reason)) BETWEEN 1 AND 1000),
    recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    UNIQUE (seller_id, profile_version),
    CHECK (decision = 'approve' OR reason IS NOT NULL)
);

CREATE INDEX seller_profile_decisions_editor ON auctions.seller_profile_decisions (editor_account_id);

GRANT SELECT ON auctions.shipping_cities TO auctions_app;
GRANT SELECT, INSERT ON auctions.seller_profiles, auctions.seller_profile_decisions TO auctions_app;
GRANT UPDATE (display_name, phone, shipping_city_id, status, version, review_comment)
    ON auctions.seller_profiles TO auctions_app;
GRANT UPDATE (seller_approved_at) ON auctions.accounts TO auctions_app;
