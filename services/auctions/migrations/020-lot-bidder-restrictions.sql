-- Старые отметки не содержат номера лота. Сохраняем их для сверки без
-- автоматического распространения на лоты покупателя.
COMMENT ON COLUMN auctions.accounts.bidder_blocked_at IS
    'Legacy account flag. Not used for bid eligibility since migration 020.';

-- Только действующие ограничения. Изменения допуска сериализуются со ставками
-- по аукциону и лоту. Журнал решений редактора ведётся отдельно в RT-006.
CREATE TABLE auctions.lot_bidder_restrictions (
    lot_id uuid NOT NULL REFERENCES auctions.lots (id),
    buyer_id uuid NOT NULL REFERENCES auctions.accounts (id),
    editor_id uuid NOT NULL REFERENCES auctions.accounts (id),
    reason text NOT NULL CHECK (char_length(reason) BETWEEN 1 AND 1000 AND btrim(reason) <> ''),
    blocked_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    PRIMARY KEY (lot_id, buyer_id)
);

CREATE INDEX lot_bidder_restrictions_buyer ON auctions.lot_bidder_restrictions (buyer_id);
CREATE INDEX lot_bidder_restrictions_editor ON auctions.lot_bidder_restrictions (editor_id);

GRANT SELECT (lot_id, buyer_id) ON auctions.lot_bidder_restrictions TO auctions_app;
