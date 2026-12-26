-- Для старых публикаций нет истории имён. Не раскрываем непроверенные изменения профиля.
UPDATE auctions.lots l
SET details = l.details || jsonb_build_object(
    'sellerDisplayName', CASE WHEN s.status = 'approved' THEN s.display_name ELSE 'Продавец' END
)
FROM auctions.seller_profiles s
WHERE s.id = l.seller_id AND NOT (l.details ? 'sellerDisplayName');

-- startsAt нормализован к ISO UTC с миллисекундами. Лексикографический порядок совпадает с календарным.
CREATE INDEX auction_events_catalog ON auctions.auction_events
    ((details ->> 'startsAt') COLLATE "C", id)
    WHERE publication_id IS NOT NULL AND status IN ('scheduled', 'live', 'paused');
