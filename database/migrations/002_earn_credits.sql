-- Migration 002: Earn Credits System (Activities, Submissions, and Ledger Integration)

CREATE SEQUENCE IF NOT EXISTS earn_sub_seq START 100;

CREATE TABLE IF NOT EXISTS earn_activities (
    activity_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    title VARCHAR(160) NOT NULL,
    category VARCHAR(80) NOT NULL,
    description TEXT NOT NULL,
    instructions TEXT NOT NULL DEFAULT '',
    credit_reward INTEGER NOT NULL CHECK (credit_reward > 0 AND credit_reward <= 5000),
    participation_type VARCHAR(20) NOT NULL DEFAULT 'one_time' CHECK (participation_type IN ('one_time', 'repeatable')),
    max_completions INTEGER CHECK (max_completions IS NULL OR max_completions > 0),
    period_limit_count INTEGER CHECK (period_limit_count IS NULL OR period_limit_count > 0),
    period_limit_unit VARCHAR(20) CHECK (period_limit_unit IS NULL OR period_limit_unit IN ('day', 'week', 'month')),
    cooldown_hours INTEGER NOT NULL DEFAULT 0 CHECK (cooldown_hours >= 0),
    evidence_required BOOLEAN NOT NULL DEFAULT TRUE,
    evidence_instructions TEXT NOT NULL DEFAULT 'Provide a brief summary and upload supporting proof (certificate, screenshot, or photo).',
    image_url TEXT,
    starts_at TIMESTAMPTZ,
    deadline_at TIMESTAMPTZ,
    status VARCHAR(20) NOT NULL DEFAULT 'published' CHECK (status IN ('draft', 'published', 'inactive', 'archived')),
    created_by UUID REFERENCES users(user_id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT chk_earn_period_pair CHECK (
        (period_limit_count IS NULL AND period_limit_unit IS NULL) OR
        (period_limit_count IS NOT NULL AND period_limit_unit IS NOT NULL)
    ),
    CONSTRAINT chk_earn_window CHECK (
        deadline_at IS NULL OR starts_at IS NULL OR deadline_at >= starts_at
    )
);

CREATE TABLE IF NOT EXISTS activity_submissions (
    submission_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    submission_code VARCHAR(20) NOT NULL UNIQUE DEFAULT ('ERN-' || LPAD(nextval('earn_sub_seq')::TEXT, 5, '0')),
    activity_id UUID NOT NULL REFERENCES earn_activities(activity_id) ON DELETE RESTRICT,
    student_id UUID NOT NULL REFERENCES users(user_id) ON DELETE RESTRICT,
    status VARCHAR(20) NOT NULL DEFAULT 'in_progress' CHECK (
        status IN ('in_progress', 'pending_review', 'approved', 'rejected', 'completed')
    ),
    evidence_text TEXT NOT NULL DEFAULT '',
    evidence_url TEXT,
    evidence_file_name VARCHAR(255),
    credits_awarded INTEGER NOT NULL DEFAULT 0 CHECK (credits_awarded >= 0),
    rejection_reason TEXT,
    reviewed_by UUID REFERENCES users(user_id) ON DELETE SET NULL,
    reviewed_at TIMESTAMPTZ,
    submitted_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Prevent concurrent duplicate active/pending submissions for the same student & activity
CREATE UNIQUE INDEX IF NOT EXISTS idx_one_active_submission_per_user_activity
    ON activity_submissions(activity_id, student_id)
    WHERE status IN ('in_progress', 'pending_review');

CREATE INDEX IF NOT EXISTS idx_activity_submissions_student
    ON activity_submissions(student_id, activity_id, status);

CREATE INDEX IF NOT EXISTS idx_activity_submissions_status
    ON activity_submissions(status, created_at DESC);

-- Extend existing credit_transactions ledger to support 'Earned' rewards
ALTER TABLE credit_transactions DROP CONSTRAINT IF EXISTS credit_transactions_type_check;
ALTER TABLE credit_transactions ADD CONSTRAINT credit_transactions_type_check
    CHECK (type IN ('Bonus', 'Hold', 'Release', 'Refund', 'Adjustment', 'Earned'));

ALTER TABLE credit_transactions
    ADD COLUMN IF NOT EXISTS earn_submission_id UUID REFERENCES activity_submissions(submission_id) ON DELETE SET NULL;

-- Guarantee at most one 'Earned' ledger transaction per approved submission
CREATE UNIQUE INDEX IF NOT EXISTS idx_unique_earned_per_submission
    ON credit_transactions(earn_submission_id)
    WHERE type = 'Earned' AND earn_submission_id IS NOT NULL;
