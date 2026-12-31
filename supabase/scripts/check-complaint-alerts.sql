-- Read-only. Run in Supabase SQL Editor. No report text, personal details or credentials.
-- The event time is in Malaysia time. Preferences reflect current settings.
WITH recent AS (
    SELECT n."notificationId", n."createdAt", n.event, c."submittedByUserId" AS owner
    FROM public."Notification" n
    JOIN public."Complaint" c USING ("complaintId")
    WHERE n.event IN ('submitted', 'status', 'resolved')
    ORDER BY n."createdAt" DESC
    LIMIT 10
)
SELECT r."createdAt" AT TIME ZONE 'Asia/Kuala_Lumpur' AS event_myt,
       r.event,
       CASE WHEN j.chat IS NOT NULL THEN 'Telegram'
            WHEN j.device IS NOT NULL THEN 'Web Push'
            WHEN r.event = 'submitted' THEN 'In-app only'
            ELSE 'No external job' END AS channel,
       j.state, j.attempts, j.due AT TIME ZONE 'Asia/Kuala_Lumpur' AS due_myt,
       u."isTelegramLinked" AS linked,
       p."telegramAlerts" AND r.event = ANY(p."telegramEvents") AS telegram_enabled,
       p."telegramAlerts" AS telegram_master, r.event = ANY(p."telegramEvents") AS telegram_event,
       r.event = ANY(p."pushEvents") AS push_enabled,
       (SELECT count(*) FROM mutiara_private.push_device d WHERE d.owner_id = r.owner) AS devices,
       p."quietHours" AS quiet_hours,
       (SELECT count(*) FROM pg_publication_tables WHERE pubname='supabase_realtime'
          AND schemaname='public' AND tablename IN ('Notification','UserNotification')) AS realtime_tables
FROM recent r
JOIN public."User" u ON u."userId" = r.owner
JOIN public."NotificationPreference" p ON p."userId" = r.owner
LEFT JOIN mutiara_private.notification_job j ON j.notice = r."notificationId" AND j.recipient = r.owner
ORDER BY r."createdAt" DESC, channel;
