const bcrypt = require('bcryptjs');
const { withTransaction } = require('../config/db');
(async () => {
  const hash = await bcrypt.hash('Campus2026!', 10);
  await withTransaction(async (client) => {
    for (const [k, v] of [['approved_domains', ['northbridge.edu', 'iub.edu.bd']], ['welcome_credits', 120], ['pending_expiry_hours', 48], ['auto_complete_hours', 48], ['max_listing_credits', 500]]) {
      await client.query(`INSERT INTO platform_settings (setting_key, setting_value) VALUES ($1,$2::jsonb) ON CONFLICT (setting_key) DO NOTHING`, [k, JSON.stringify(v)]);
    }
    const people = [
      ['Amina Rahman', 'amina.rahman@northbridge.edu', 'Computer Science', 'student', 12],
      ['Daniel Kim', 'daniel.kim@northbridge.edu', 'Electrical Engineering', 'student', 9],
      ['Maya Patel', 'maya.patel@northbridge.edu', 'Computer Science', 'student', 14],
      ['Sam Lee', 'sam.lee@northbridge.edu', 'Mathematics', 'student', 7],
      ['Jordan Ali', 'jordan.ali@northbridge.edu', 'Mechanical Engineering', 'student', 11],
      ['Campus Admin', 'admin@northbridge.edu', 'Student Affairs Administration', 'admin', 0],
    ];
    const users = {};
    for (const [name, email, dept, role, comp] of people) {
      const ex = await client.query(`SELECT * FROM users WHERE university_email = $1`, [email]);
      if (ex.rows.length) { users[email] = ex.rows[0]; continue; }
      const u = (await client.query(`INSERT INTO users (full_name, university_email, password_hash, department, role, is_verified, credit_balance, completed_exchanges, member_since) VALUES ($1,$2,$3,$4,$5,TRUE,120,$6,'2026-09-01T09:00:00Z') RETURNING *`, [name, email, hash, dept, role, comp])).rows[0];
      users[email] = u;
      await client.query(`INSERT INTO credit_transactions (user_id, type, amount, balance_after, description) VALUES ($1,'Bonus',120,120,'Welcome campus credit bonus upon email verification')`, [u.user_id]);
    }
    const cnt = (await client.query(`SELECT COUNT(*)::INTEGER AS c FROM listings`)).rows[0].c;
    if (cnt === 0) {
      const a = users['amina.rahman@northbridge.edu'], d = users['daniel.kim@northbridge.edu'], m = users['maya.patel@northbridge.edu'], s = users['sam.lee@northbridge.edu'], j = users['jordan.ali@northbridge.edu'];
      const items = [
        [d.user_id, 'asset', 'Arduino Uno Kit', 'A practical starter set for your next electronics project.', 'Electronics', 'Electronics', 'Includes Arduino Uno board, USB cable, breadboard, LEDs, resistors, and jumper wires.', 15, 'item', 'Weekdays 10 AM-4 PM', 'Engineering Hall'],
        [m.user_id, 'skill', 'Python Programming Help', '1:1 study session for data structures and debugging.', 'Computer Science', 'Computer Science', 'One-on-one Python tutoring covering loops, OOP, Pandas, and coursework debugging.', 20, 'session', 'Mon/Wed/Fri 2 PM-6 PM', 'Science Library 2B'],
        [s.user_id, 'asset', 'Graphing Calculator', 'TI-84 Plus — ideal for calculus and statistics exams.', 'Mathematics', 'Mathematics', 'Clean TI-84 Plus with fresh AAA batteries and slide cover.', 10, 'item', 'Daily 9 AM-7 PM', 'Math Building Lobby'],
        [j.user_id, 'asset', 'Lab Tools Set', 'Calipers, ruler & safety glasses for engineering labs.', 'Engineering', 'Engineering', 'Digital Vernier caliper, 30cm stainless steel ruler, and ANSI safety glasses.', 12, 'item', 'Tue/Thu 11 AM-5 PM', 'Maker Lab Desk'],
        [d.user_id, 'asset', 'Arduino Sensor Pack', 'Motion, light and distance sensors.', 'Electronics', 'Electronics', 'HC-SR04 ultrasonic, PIR motion, DHT11 temp/humidity, and LDR modules.', 8, 'item', 'Weekdays 10 AM-4 PM', 'Engineering Hall'],
        [m.user_id, 'skill', 'Microcontroller Help', 'Debugging and embedded project guidance.', 'Computer Science', 'Electronics', 'Hands-on session for wiring, serial monitor debugging, and sensor calibration.', 18, 'session', 'Tue/Thu 3 PM-7 PM', 'Innovation Hub'],
        [a.user_id, 'skill', 'Web Development & CSS Review', 'Responsive layout, HTML5, CSS Grid and JS mentoring.', 'Computer Science', 'Computer Science', '1-hour code review for web programming coursework and REST API integration.', 15, 'session', 'Weekdays 1 PM-5 PM', 'CS Commons'],
        [a.user_id, 'asset', 'USB-C Multiport Hub', '7-in-1 HDMI & Ethernet adapter for lab demos.', 'Electronics', 'Computer Science', 'Aluminum 7-in-1 USB-C hub with 4K HDMI, Ethernet, and SD card reader.', 6, 'item', 'Weekdays 10 AM-5 PM', 'CS Commons'],
      ];
      const L = [];
      for (const it of items) L.push((await client.query(`INSERT INTO listings (owner_id,type,title,tagline,category,subject,description,credit_value,pricing_unit,availability,pickup_location,status) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,'active') RETURNING *`, it)).rows[0]);
      const ex1 = (await client.query(`INSERT INTO exchange_requests (transaction_code,listing_id,borrower_id,owner_id,credit_value,requested_date,pickup_time,return_date,message,status,accepted_at,borrowed_at,created_at) VALUES ('SS-00124',$1,$2,$3,15,'2026-12-06','10:00 AM','2026-12-09','I need this kit for my electronics coursework project.','borrowed',NOW()-INTERVAL '3 days',NOW()-INTERVAL '2 days',NOW()-INTERVAL '4 days') RETURNING *`, [L[0].listing_id, a.user_id, d.user_id])).rows[0];
      await client.query(`UPDATE users SET credit_balance = credit_balance - 15 WHERE user_id = $1`, [a.user_id]);
      await client.query(`INSERT INTO credit_transactions (user_id,request_id,type,amount,balance_after,description) VALUES ($1,$2,'Hold',-15,105,'Credits held for Arduino Uno Kit (SS-00124)')`, [a.user_id, ex1.request_id]);
      await client.query(`INSERT INTO messages (request_id,sender_id,body) VALUES ($1,$2,'I need this kit for my electronics coursework project.'),($1,$3,'Sure! Meet me at Engineering Hall at 10 AM.')`, [ex1.request_id, a.user_id, d.user_id]);
      const ex3 = (await client.query(`INSERT INTO exchange_requests (transaction_code,listing_id,borrower_id,owner_id,credit_value,requested_date,pickup_time,return_date,message,status,accepted_at,borrowed_at,returned_at,completed_at) VALUES ('SS-00123',$1,$2,$3,15,'2026-11-24','01:00 PM','2026-11-26','Thanks for the CSS Grid review!','complete',NOW()-INTERVAL '10 days',NOW()-INTERVAL '9 days',NOW()-INTERVAL '8 days',NOW()-INTERVAL '8 days') RETURNING *`, [L[6].listing_id, s.user_id, a.user_id])).rows[0];
      await client.query(`UPDATE users SET credit_balance = credit_balance - 15 WHERE user_id = $1`, [s.user_id]);
      await client.query(`INSERT INTO credit_transactions (user_id,request_id,type,amount,balance_after,description) VALUES ($1,$2,'Hold',-15,105,'Credits held for Web Development & CSS Review (SS-00123)')`, [s.user_id, ex3.request_id]);
      await client.query(`UPDATE users SET credit_balance = credit_balance + 15 WHERE user_id = $1`, [a.user_id]);
      await client.query(`INSERT INTO credit_transactions (user_id,request_id,type,amount,balance_after,description) VALUES ($1,$2,'Release',15,120,'Credits earned for Web Development & CSS Review (SS-00123)')`, [a.user_id, ex3.request_id]);
      await client.query(`INSERT INTO exchange_requests (transaction_code,listing_id,borrower_id,owner_id,credit_value,requested_date,pickup_time,return_date,message,status) VALUES ('SS-00125',$1,$2,$3,20,'2026-12-08','02:00 PM','2026-12-08','Need help with Python recursion.','pending')`, [L[1].listing_id, a.user_id, m.user_id]);
      const ex4 = (await client.query(`INSERT INTO exchange_requests (transaction_code,listing_id,borrower_id,owner_id,credit_value,requested_date,pickup_time,return_date,message,status,accepted_at,borrowed_at,returned_at) VALUES ('SS-00126',$1,$2,$3,12,'2026-12-01','11:00 AM','2026-12-03','Calipers for mechanical lab.','returned',NOW()-INTERVAL '4 days',NOW()-INTERVAL '3 days',NOW()-INTERVAL '1 day') RETURNING *`, [L[3].listing_id, s.user_id, j.user_id])).rows[0];
      await client.query(`UPDATE users SET credit_balance = credit_balance - 12 WHERE user_id = $1`, [s.user_id]);
      await client.query(`INSERT INTO credit_transactions (user_id,request_id,type,amount,balance_after,description) VALUES ($1,$2,'Hold',-12,93,'Credits held for Lab Tools Set (SS-00126)')`, [s.user_id, ex4.request_id]);
      await client.query(`INSERT INTO issue_reports (issue_code,request_id,reported_by,category,description,status) VALUES ('ISS-10042',$1,$2,'Item Condition','Safety glasses hinge slightly loose upon return.','open')`, [ex4.request_id, j.user_id]);
      await client.query(`INSERT INTO exchange_requests (transaction_code,listing_id,borrower_id,owner_id,credit_value,requested_date,pickup_time,return_date,message,status) VALUES ('SS-00127',$1,$2,$3,6,'2026-12-07','03:00 PM','2026-12-09','Need HDMI adapter for capstone demo.','pending')`, [L[7].listing_id, j.user_id, a.user_id]);
    }

    const earnCnt = (await client.query(`SELECT COUNT(*)::INTEGER AS c FROM earn_activities`)).rows[0].c;
    if (earnCnt === 0) {
      const a = users['amina.rahman@northbridge.edu'];
      const d = users['daniel.kim@northbridge.edu'];
      const admin = users['admin@northbridge.edu'];
      const activities = [
        [
          'Python Programming Fundamentals Course',
          'Online Courses',
          'Complete an approved introductory Python programming course (e.g., Coursera, edX, or university MOOC) and submit your completion certificate.',
          '1. Enroll in and finish an approved Python fundamentals course.\n2. Download your completion certificate or grade transcript.\n3. Upload the certificate and include the course URL or institution name.',
          25, 'one_time', 1, null, null, 0, true,
          'Upload a PDF or screenshot of your completion certificate.',
          null, 'published', admin.user_id,
        ],
        [
          'Campus Sustainability & Library Volunteering',
          'Campus Volunteering',
          'Volunteer for at least 2 hours at a campus library, green initiative, or student orientation booth.',
          '1. Sign in with the campus volunteer coordinator.\n2. Complete your 2-hour shift.\n3. Submit a photo or signed supervisor note.',
          20, 'repeatable', 6, 1, 'month', 168, true,
          'Upload a photo from your shift or signed supervisor confirmation.',
          null, 'published', admin.user_id,
        ],
        [
          'Git & Collaborative Engineering Workshop',
          'Workshops',
          'Attend the Department of Computer Science hands-on workshop on Git branching, pull requests, and code reviews.',
          '1. Attend the full 90-minute workshop session.\n2. Capture the attendance QR confirmation or workshop badge.',
          15, 'one_time', 1, null, null, 0, true,
          'Upload your attendance confirmation screenshot or event badge.',
          null, 'published', admin.user_id,
        ],
        [
          'Weekly Algorithmic Coding Challenge',
          'Learning Challenges',
          'Solve this week’s 3 campus algorithmic problem-solving tasks in Python, C++, or JavaScript.',
          '1. Complete all 3 weekly challenge problems.\n2. Take a screenshot of your passing test suite or share your solution summary.',
          15, 'repeatable', 12, 1, 'week', 72, true,
          'Upload a screenshot of your passing submission and briefly describe your approach.',
          null, 'published', admin.user_id,
        ],
        [
          'Peer Study Guide & Community Notes',
          'Community Contributions',
          'Share a verified, well-structured study guide or lab safety checklist for fellow students.',
          '1. Prepare a clear, original study guide or summary.\n2. Submit the notes or screenshot for faculty/admin review.',
          18, 'repeatable', 4, 2, 'month', 48, true,
          'Describe your contribution and attach a preview image or PDF.',
          null, 'published', admin.user_id,
        ],
      ];

      const insertedActs = [];
      for (const act of activities) {
        insertedActs.push((await client.query(
          `INSERT INTO earn_activities (
             title, category, description, instructions, credit_reward, participation_type,
             max_completions, period_limit_count, period_limit_unit, cooldown_hours,
             evidence_required, evidence_instructions, deadline_at, status, created_by
           ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15) RETURNING *`,
          act
        )).rows[0]);
      }

      // Seed one approved submission for Amina (+15 credits) and one pending review for Daniel
      const sub1 = (await client.query(
        `INSERT INTO activity_submissions (
           submission_code, activity_id, student_id, status, evidence_text, credits_awarded,
           reviewed_by, reviewed_at, submitted_at
         ) VALUES ('ERN-00098', $1, $2, 'approved', 'Attended the full Git & Collaborative Engineering Workshop and completed the branching lab.', 15, $3, NOW() - INTERVAL '2 days', NOW() - INTERVAL '3 days') RETURNING *`,
        [insertedActs[2].activity_id, a.user_id, admin.user_id]
      )).rows[0];
      const uAmina = (await client.query(`UPDATE users SET credit_balance = credit_balance + 15 WHERE user_id = $1 RETURNING credit_balance`, [a.user_id])).rows[0];
      await client.query(
        `INSERT INTO credit_transactions (user_id, request_id, earn_submission_id, type, amount, balance_after, description, created_by)
         VALUES ($1, NULL, $2, 'Earned', 15, $3, $4, $5)`,
        [a.user_id, sub1.submission_id, uAmina.credit_balance, `Earned 15 credits – ${insertedActs[2].title}`, admin.user_id]
      );

      await client.query(
        `INSERT INTO activity_submissions (
           submission_code, activity_id, student_id, status, evidence_text, submitted_at
         ) VALUES ('ERN-00099', $1, $2, 'pending_review', 'Completed all 3 weekly algorithmic challenges using Python with O(n log n) solutions.', NOW() - INTERVAL '4 hours')`,
        [insertedActs[3].activity_id, d.user_id]
      );
    }
  });
  console.log('Seed complete! Demo login: amina.rahman@northbridge.edu / Campus2026! | Admin: admin@northbridge.edu / Campus2026!');
  process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
