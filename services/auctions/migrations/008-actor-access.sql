CREATE TABLE auctions.editor_invitations (
    id uuid PRIMARY KEY,
    email text NOT NULL,
    invited_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    revoked_at timestamptz
);

CREATE UNIQUE INDEX editor_invitations_active_email
    ON auctions.editor_invitations (email) WHERE revoked_at IS NULL;

ALTER TABLE auctions.accounts ADD COLUMN seller_approved_at timestamptz;

ALTER TABLE auctions.sessions
    ADD COLUMN editor_invitation_id uuid REFERENCES auctions.editor_invitations (id),
    ADD COLUMN editor_assertion_id uuid UNIQUE,
    ADD CONSTRAINT sessions_editor_identity_pair
        CHECK ((editor_invitation_id IS NULL) = (editor_assertion_id IS NULL));

CREATE INDEX sessions_editor_invitation
    ON auctions.sessions (editor_invitation_id) WHERE editor_invitation_id IS NOT NULL;

GRANT SELECT ON auctions.editor_invitations TO auctions_app;
