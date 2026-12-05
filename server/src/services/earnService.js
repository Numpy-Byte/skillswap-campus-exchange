const PERIOD_INTERVALS = {
  day: '1 day',
  week: '7 days',
  month: '1 month',
};

function computeStudentStatus(activeSubmission, latestSubmission, approvedCount, activity) {
  if (activeSubmission) return activeSubmission.status; // 'in_progress' | 'pending_review'
  if (activity.participation_type === 'one_time' && approvedCount >= 1) return 'completed';
  if (latestSubmission && latestSubmission.status === 'rejected') return 'rejected';
  if (approvedCount >= 1) {
    if (activity.max_completions && approvedCount >= activity.max_completions) return 'completed';
    return 'approved';
  }
  return 'not_started';
}

async function evaluateActivityEligibility(clientOrPool, activity, studentId, now = new Date()) {
  const subsRes = await clientOrPool.query(
    `SELECT submission_id, submission_code, status, evidence_text, evidence_url, evidence_file_name,
            credits_awarded, rejection_reason, reviewed_at, submitted_at, created_at, updated_at
     FROM activity_submissions
     WHERE activity_id = $1 AND student_id = $2
     ORDER BY created_at DESC`,
    [activity.activity_id, studentId]
  );
  const subs = subsRes.rows;
  const approvedSubs = subs.filter(s => s.status === 'approved' || s.status === 'completed');
  const approvedCount = approvedSubs.length;
  const activeSubmission = subs.find(s => s.status === 'in_progress' || s.status === 'pending_review') || null;
  const latestSubmission = subs[0] || null;
  const studentStatus = computeStudentStatus(activeSubmission, latestSubmission, approvedCount, activity);

  let eligible = true;
  let reason = null;
  let nextEligibleAt = null;
  let periodUsed = 0;

  if (activity.status !== 'published') {
    eligible = false;
    reason = 'This activity is currently not open for participation.';
  } else if (activity.starts_at && now < new Date(activity.starts_at)) {
    eligible = false;
    reason = `Activity opens on ${new Date(activity.starts_at).toLocaleDateString()}.`;
  } else if (activity.deadline_at && now > new Date(activity.deadline_at)) {
    eligible = false;
    reason = 'The deadline for this activity has passed.';
  } else if (activeSubmission && activeSubmission.status === 'pending_review') {
    eligible = false;
    reason = 'You already have a submission pending administrator review.';
  } else if (activity.participation_type === 'one_time') {
    if (approvedCount >= 1) {
      eligible = false;
      reason = 'You have already completed this one-time activity.';
    }
  } else {
    // Repeatable activity rules
    if (activity.max_completions && approvedCount >= activity.max_completions) {
      eligible = false;
      reason = `Maximum completions (${activity.max_completions}) reached.`;
    }

    if (eligible && activity.period_limit_count && activity.period_limit_unit) {
      const interval = PERIOD_INTERVALS[activity.period_limit_unit];
      if (interval) {
        const pRes = await clientOrPool.query(
          `SELECT COUNT(*)::INTEGER AS c
           FROM activity_submissions
           WHERE activity_id = $1 AND student_id = $2
             AND status IN ('pending_review', 'approved', 'completed')
             AND COALESCE(submitted_at, created_at) >= ($3::timestamptz - $4::interval)`,
          [activity.activity_id, studentId, now.toISOString(), interval]
        );
        periodUsed = pRes.rows[0].c;
        if (periodUsed >= activity.period_limit_count) {
          eligible = false;
          reason = `Participation limit (${activity.period_limit_count} per ${activity.period_limit_unit}) reached.`;
        }
      }
    }

    if (eligible && activity.cooldown_hours > 0 && approvedSubs.length > 0) {
      const lastTime = new Date(approvedSubs[0].reviewed_at || approvedSubs[0].submitted_at || approvedSubs[0].created_at);
      const unlockAt = new Date(lastTime.getTime() + activity.cooldown_hours * 3600 * 1000);
      if (now < unlockAt) {
        eligible = false;
        nextEligibleAt = unlockAt.toISOString();
        reason = `Cooldown active. Next eligible submission: ${unlockAt.toLocaleString()}.`;
      }
    }
  }

  let remainingAttempts = null;
  if (activity.participation_type === 'one_time') {
    remainingAttempts = Math.max(0, 1 - approvedCount);
  } else {
    const candidates = [];
    if (activity.max_completions != null) candidates.push(Math.max(0, activity.max_completions - approvedCount));
    if (activity.period_limit_count != null) candidates.push(Math.max(0, activity.period_limit_count - periodUsed));
    if (candidates.length > 0) remainingAttempts = Math.min(...candidates);
  }

  return {
    eligible,
    reason,
    studentStatus,
    approvedCount,
    remainingAttempts,
    nextEligibleAt,
    periodUsed,
    activeSubmission,
    latestSubmission,
  };
}

module.exports = { PERIOD_INTERVALS, computeStudentStatus, evaluateActivityEligibility };
