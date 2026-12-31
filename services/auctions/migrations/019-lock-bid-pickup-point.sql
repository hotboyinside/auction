-- Сервис может удерживать строки справочника до решения по ставке,
-- но не имеет права менять адрес, доступность или название города.
CREATE FUNCTION auctions.lock_bid_pickup_point(point_id uuid, expected_city_id uuid)
RETURNS boolean
LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, pg_temp
AS $$
    SELECT true
    FROM auctions.pickup_points p
    JOIN auctions.shipping_cities c ON c.id = p.city_id
    WHERE p.id = point_id AND p.city_id = expected_city_id AND p.is_active
    FOR SHARE OF p, c
$$;

REVOKE ALL ON FUNCTION auctions.lock_bid_pickup_point(uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION auctions.lock_bid_pickup_point(uuid, uuid) TO auctions_app;
