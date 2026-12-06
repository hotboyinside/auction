\set ON_ERROR_STOP on
\getenv owner_password AUCTION_DB_OWNER_PASSWORD
\getenv app_password AUCTION_DB_APP_PASSWORD
CREATE ROLE auctions_owner LOGIN PASSWORD :'owner_password';
CREATE ROLE deals_owner LOGIN PASSWORD :'owner_password';
CREATE ROLE auctions_app LOGIN PASSWORD :'app_password';
CREATE ROLE deals_app LOGIN PASSWORD :'app_password';
CREATE DATABASE auctions OWNER auctions_owner;
CREATE DATABASE deals OWNER deals_owner;
REVOKE CONNECT ON DATABASE auctions FROM PUBLIC;
REVOKE CONNECT ON DATABASE deals FROM PUBLIC;
GRANT CONNECT ON DATABASE auctions TO auctions_app;
GRANT CONNECT ON DATABASE deals TO deals_app;
