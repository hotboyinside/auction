-- Сама привязка фото к опубликованному лоту служит заданием на создание копии.
ALTER TABLE auctions.lot_photos
    ADD COLUMN next_attempt_at timestamptz NOT NULL DEFAULT now(),
    ADD COLUMN published_at timestamptz;

CREATE INDEX lot_photos_pending ON auctions.lot_photos (next_attempt_at, public_key)
    WHERE published_at IS NULL;

GRANT UPDATE (next_attempt_at, published_at) ON auctions.lot_photos TO auctions_app;
