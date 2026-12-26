-- Старый сервис передаёт public_reason, новый передаёт только код.
-- На время совместной работы и отката сохраняем оба представления.
ALTER TABLE auctions.lot_withdrawals ADD COLUMN public_reason_code text;

CREATE FUNCTION auctions.sync_withdrawal_reason() RETURNS trigger
    LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp
    AS $$
    BEGIN
        SELECT code, label INTO NEW.public_reason_code, NEW.public_reason
        FROM (VALUES
            ('lot_withdrawn', 'Лот снят редактором до открытия торгов'),
            ('all_lots_withdrawn', 'Аукцион отменён до начала торгов, поскольку все лоты сняты')
        ) AS reasons(code, label)
        WHERE (NEW.public_reason_code IS NOT NULL OR NEW.public_reason IS NOT NULL)
          AND (NEW.public_reason_code IS NULL OR NEW.public_reason_code = code)
          AND (NEW.public_reason IS NULL OR NEW.public_reason = label);

        IF NOT FOUND THEN
            RAISE EXCEPTION 'Invalid public withdrawal reason' USING ERRCODE = '23514';
        END IF;

        RETURN NEW;
    END;
    $$;

CREATE TRIGGER sync_withdrawal_reason
    BEFORE INSERT OR UPDATE OF public_reason, public_reason_code ON auctions.lot_withdrawals
    FOR EACH ROW EXECUTE FUNCTION auctions.sync_withdrawal_reason();

-- Тот же триггер заполняет коды прежних записей. Закрытое поле reason не меняется.
UPDATE auctions.lot_withdrawals SET public_reason_code = NULL;

ALTER TABLE auctions.lot_withdrawals
    ALTER COLUMN public_reason_code SET NOT NULL,
    ADD CONSTRAINT lot_withdrawals_public_reason_code_check
    CHECK (public_reason_code IN ('lot_withdrawn', 'all_lots_withdrawn'));
