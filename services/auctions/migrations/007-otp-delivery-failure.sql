ALTER TABLE auctions.email_challenge_outbox
    ADD COLUMN failure_code text CHECK (failure_code = 'invalid_encrypted_code');

GRANT UPDATE (failure_code) ON auctions.email_challenge_outbox TO auctions_app;
