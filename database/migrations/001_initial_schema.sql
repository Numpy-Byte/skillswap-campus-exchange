CREATE EXTENSION IF NOT EXISTS "pgcrypto";

CREATE TABLE IF NOT EXISTS users (
    user_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    full_name VARCHAR(120) NOT NULL,
    university_email VARCHAR(255) NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    department VARCHAR(120) NOT NULL DEFAULT 'General Studies',
    university VARCHAR(150) NOT NULL DEFAULT 'Northbridge University',
    role VARCHAR(20) NOT NULL DEFAULT 'student' CHECK (role IN ('student', 'admin')),
    account_status VARCHAR(20) NOT NULL DEFAULT 'active' CHECK (account_status IN ('active', 'suspended')),
    suspension_reason TEXT,
    is_verified BOOLEAN NOT NULL DEFAULT FALSE,
    credit_balance INTEGER NOT NULL DEFAULT 0 CHECK (credit_balance >= 0),
    completed_exchanges INTEGER NOT NULL DEFAULT 0 CHECK (completed_exchanges >= 0),
    failed_login_attempts INTEGER NOT NULL DEFAULT 0,
    locked_until TIMESTAMPTZ,
    last_active_at TIMESTAMPTZ,
    token_version INTEGER NOT NULL DEFAULT 1,
    notify_email BOOLEAN NOT NULL DEFAULT TRUE,
    notify_in_app BOOLEAN NOT NULL DEFAULT TRUE,
    show_department BOOLEAN NOT NULL DEFAULT TRUE,
    member_since TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS auth_tokens (
    token_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    token_hash VARCHAR(128) NOT NULL UNIQUE,
    token_type VARCHAR(30) NOT NULL CHECK (token_type IN ('email_verify', 'password_reset')),
    expires_at TIMESTAMPTZ NOT NULL,
    used_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS listings (
    listing_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_id UUID NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    type VARCHAR(20) NOT NULL CHECK (type IN ('asset', 'skill')),
    title VARCHAR(160) NOT NULL,
    tagline VARCHAR(220) DEFAULT '',
    category VARCHAR(100) NOT NULL,
    subject VARCHAR(100) NOT NULL DEFAULT '',
    description TEXT NOT NULL,
    credit_value INTEGER NOT NULL CHECK (credit_value > 0 AND credit_value <= 5000),
    pricing_unit VARCHAR(20) NOT NULL DEFAULT 'item' CHECK (pricing_unit IN ('item', 'session')),
    availability VARCHAR(160) NOT NULL,
    pickup_location VARCHAR(160) NOT NULL DEFAULT 'North Campus',
    campus VARCHAR(120) NOT NULL DEFAULT 'North Campus',
    photo_url TEXT,
    status VARCHAR(20) NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'paused', 'hidden', 'removed')),
    moderation_reason TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE SEQUENCE IF NOT EXISTS exchange_tx_seq START 120;

CREATE TABLE IF NOT EXISTS exchange_requests (
    request_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    transaction_code VARCHAR(20) NOT NULL UNIQUE DEFAULT ('SS-' || LPAD(nextval('exchange_tx_seq')::TEXT, 5, '0')),
    listing_id UUID NOT NULL REFERENCES listings(listing_id) ON DELETE RESTRICT,
    borrower_id UUID NOT NULL REFERENCES users(user_id) ON DELETE RESTRICT,
    owner_id UUID NOT NULL REFERENCES users(user_id) ON DELETE RESTRICT,
    credit_value INTEGER NOT NULL CHECK (credit_value > 0),
    requested_date DATE NOT NULL,
    pickup_time VARCHAR(40) NOT NULL,
    return_date DATE NOT NULL,
    message TEXT NOT NULL DEFAULT '',
    decline_reason TEXT,
    status VARCHAR(20) NOT NULL DEFAULT 'pending' CHECK (
        status IN ('pending', 'accepted', 'borrowed', 'returned', 'complete', 'declined', 'cancelled')
    ),
    is_flagged BOOLEAN NOT NULL DEFAULT FALSE,
    flag_reason TEXT,
    accepted_at TIMESTAMPTZ,
    borrowed_at TIMESTAMPTZ,
    returned_at TIMESTAMPTZ,
    completed_at TIMESTAMPTZ,
    declined_at TIMESTAMPTZ,
    cancelled_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT chk_borrower_not_owner CHECK (borrower_id <> owner_id),
    CONSTRAINT chk_return_after_requested CHECK (return_date >= requested_date)
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_one_active_exchange_per_listing
    ON exchange_requests(listing_id) WHERE status IN ('accepted', 'borrowed');

CREATE TABLE IF NOT EXISTS credit_transactions (
    txn_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(user_id) ON DELETE RESTRICT,
    request_id UUID REFERENCES exchange_requests(request_id) ON DELETE SET NULL,
    type VARCHAR(20) NOT NULL CHECK (type IN ('Bonus', 'Hold', 'Release', 'Refund', 'Adjustment')),
    amount INTEGER NOT NULL,
    balance_after INTEGER NOT NULL CHECK (balance_after >= 0),
    description TEXT NOT NULL DEFAULT '',
    created_by UUID REFERENCES users(user_id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_unique_hold_per_request
    ON credit_transactions(request_id) WHERE type = 'Hold' AND request_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS idx_unique_settlement_per_request
    ON credit_transactions(request_id) WHERE type IN ('Release', 'Refund') AND request_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS messages (
    message_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    request_id UUID NOT NULL REFERENCES exchange_requests(request_id) ON DELETE CASCADE,
    sender_id UUID NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    body TEXT NOT NULL CHECK (LENGTH(TRIM(body)) > 0),
    is_read BOOLEAN NOT NULL DEFAULT FALSE,
    sent_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS issue_reports (
    issue_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    issue_code VARCHAR(20) NOT NULL UNIQUE DEFAULT ('ISS-' || LPAD(FLOOR(RANDOM() * 90000 + 10000)::TEXT, 5, '0')),
    request_id UUID NOT NULL REFERENCES exchange_requests(request_id) ON DELETE RESTRICT,
    reported_by UUID NOT NULL REFERENCES users(user_id) ON DELETE RESTRICT,
    category VARCHAR(80) NOT NULL,
    description TEXT NOT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'in_review', 'resolved', 'rejected')),
    internal_notes TEXT DEFAULT '',
    resolution_summary TEXT DEFAULT '',
    credit_action VARCHAR(30) DEFAULT 'none' CHECK (credit_action IN ('none', 'release_to_owner', 'refund_to_borrower')),
    resolved_by UUID REFERENCES users(user_id) ON DELETE SET NULL,
    resolved_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS notifications (
    notification_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    title VARCHAR(160) NOT NULL,
    body TEXT NOT NULL,
    link VARCHAR(255) DEFAULT '',
    is_read BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS audit_logs (
    log_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    actor_id UUID REFERENCES users(user_id) ON DELETE SET NULL,
    actor_email VARCHAR(255),
    actor_role VARCHAR(20),
    action VARCHAR(80) NOT NULL,
    target_type VARCHAR(40) NOT NULL,
    target_id VARCHAR(120),
    reason TEXT DEFAULT '',
    metadata JSONB DEFAULT '{}'::jsonb,
    ip_address VARCHAR(64),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS platform_settings (
    setting_key VARCHAR(80) PRIMARY KEY,
    setting_value JSONB NOT NULL,
    updated_by UUID REFERENCES users(user_id) ON DELETE SET NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS email_outbox (
    email_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    recipient VARCHAR(255) NOT NULL,
    subject VARCHAR(255) NOT NULL,
    body TEXT NOT NULL,
    sent_via VARCHAR(30) NOT NULL DEFAULT 'console',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
