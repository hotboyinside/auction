-- В одну миллисекунду возможны несколько отказов с одной версией лота.
-- Для прежних данных порядок таких отказов неизвестен, поэтому при полном
-- совпадении остальных признаков выбираем стабильный порядок по UUID.
ALTER TABLE auctions.bid_requests ADD COLUMN decision_number bigint;

WITH history AS (
    SELECT id, -row_number() OVER (
        PARTITION BY buyer_id, lot_id
        ORDER BY lot_version DESC, decided_at DESC, (rejection_code IS NOT NULL) DESC, id DESC
    ) AS position
    FROM auctions.bid_requests
)
UPDATE auctions.bid_requests b SET decision_number = history.position
FROM history WHERE history.id = b.id;

-- Новые решения получают положительные номера при INSERT под блокировкой
-- аукциона. Повторный PUT читает старое решение и не меняет порядок.
ALTER TABLE auctions.bid_requests ALTER COLUMN decision_number SET NOT NULL;
ALTER TABLE auctions.bid_requests ALTER COLUMN decision_number ADD GENERATED ALWAYS AS IDENTITY;

CREATE INDEX bids_buyer_lot_latest ON auctions.bid_requests (buyer_id, lot_id, decision_number DESC);
DROP INDEX auctions.bids_buyer_lot;
