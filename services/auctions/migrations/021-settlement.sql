-- Одна запись на аукцион. До старта lot_id пуст, затем указывает на открытый лот.
CREATE TABLE auctions.settlement_jobs (
    auction_id uuid PRIMARY KEY REFERENCES auctions.auction_events (id),
    lot_id uuid REFERENCES auctions.lots (id),
    due_at timestamptz(3) NOT NULL
);

CREATE INDEX settlement_jobs_due ON auctions.settlement_jobs (due_at, auction_id);
CREATE INDEX settlement_jobs_lot ON auctions.settlement_jobs (lot_id) WHERE lot_id IS NOT NULL;

-- Расписание появляется и удаляется в той же транзакции, что публикация
-- и снятие последнего лота, в том числе при обновлении работающего сервиса.
CREATE FUNCTION auctions.schedule_auction() RETURNS trigger
    LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
BEGIN
    IF NEW.status = 'scheduled' THEN
        INSERT INTO auctions.settlement_jobs (auction_id, due_at)
        VALUES (NEW.id, (NEW.details ->> 'startsAt')::timestamptz);
    ELSIF NEW.status IN ('completed', 'cancelled') THEN
        DELETE FROM auctions.settlement_jobs WHERE auction_id = NEW.id;
    END IF;
    RETURN NULL;
END;
$$;

CREATE TRIGGER schedule_auction
    AFTER UPDATE OF status ON auctions.auction_events
    FOR EACH ROW WHEN (OLD.status <> NEW.status)
    EXECUTE FUNCTION auctions.schedule_auction();

INSERT INTO auctions.settlement_jobs (auction_id, due_at)
SELECT id, (details ->> 'startsAt')::timestamptz
FROM auctions.auction_events WHERE status = 'scheduled';

INSERT INTO auctions.settlement_jobs (auction_id, lot_id, due_at)
SELECT a.id, l.id, l.ends_at
FROM auctions.auction_events a JOIN auctions.lots l ON l.auction_id = a.id
WHERE a.status = 'live' AND l.status = 'open';

-- Снятие до начала уже фиксируется в lot_withdrawals. Здесь только
-- итоги завершившихся торгов. У сервиса нет прав менять или удалять их.
CREATE TABLE auctions.lot_outcomes (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    lot_id uuid NOT NULL UNIQUE REFERENCES auctions.lots (id),
    status text NOT NULL CHECK (status IN ('sold', 'unsold')),
    finalized_at timestamptz(3) NOT NULL,
    winner_id uuid REFERENCES auctions.accounts (id),
    final_price_minor bigint CHECK (final_price_minor BETWEEN 1 AND 9007199254740991),
    delivery_quote_id uuid REFERENCES auctions.delivery_quotes (id),
    CHECK ((status = 'sold' AND winner_id IS NOT NULL AND final_price_minor IS NOT NULL
            AND delivery_quote_id IS NOT NULL)
        OR (status = 'unsold' AND winner_id IS NULL AND final_price_minor IS NULL
            AND delivery_quote_id IS NULL))
);

CREATE INDEX lot_outcomes_winner ON auctions.lot_outcomes (winner_id) WHERE winner_id IS NOT NULL;
CREATE INDEX lot_outcomes_quote ON auctions.lot_outcomes (delivery_quote_id) WHERE delivery_quote_id IS NOT NULL;

GRANT SELECT, INSERT, DELETE ON auctions.settlement_jobs TO auctions_app;
GRANT UPDATE (lot_id, due_at) ON auctions.settlement_jobs TO auctions_app;
GRANT SELECT, INSERT ON auctions.lot_outcomes TO auctions_app;
GRANT UPDATE (opened_at, hard_ends_at, finalized_at) ON auctions.lots TO auctions_app;
