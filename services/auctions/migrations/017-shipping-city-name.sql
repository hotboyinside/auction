ALTER TABLE auctions.shipping_cities
    ADD CONSTRAINT shipping_cities_name_length
    CHECK (char_length(name) BETWEEN 1 AND 100);
