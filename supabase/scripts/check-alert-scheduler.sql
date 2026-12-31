-- Read-only. Run in Supabase SQL Editor with Cron, pg_net and Vault installed.
-- HTTP results are for all pg_net requests, so compare the time with the test.
SELECT
  (SELECT active FROM cron.job WHERE jobname = 'dispatch-mutiara-alerts' LIMIT 1) AS cron_active,
  (SELECT status FROM cron.job_run_details JOIN cron.job USING (jobid)
   WHERE jobname = 'dispatch-mutiara-alerts' ORDER BY start_time DESC LIMIT 1) AS last_run,
  EXISTS (SELECT FROM vault.decrypted_secrets WHERE name = 'notification_url'
          AND decrypted_secret = 'https://mutiara-connect.vercel.app/api/notifications/dispatch') AS production_url_matches,
  EXISTS (SELECT FROM vault.decrypted_secrets WHERE name = 'notification_secret'
          AND length(trim(decrypted_secret)) > 0) AS secret_present,
  (SELECT count(*) FROM mutiara_private.notification_job WHERE state = 'pending' AND due <= now()) AS jobs_due,
  (SELECT json_agg(h) FROM (
      SELECT created AT TIME ZONE 'Asia/Kuala_Lumpur' AS time_myt, status_code, timed_out,
        CASE WHEN status_code = 503 AND content LIKE '%Notification dispatch unavailable%'
             THEN substring(content FROM '"code"[ ]*:[ ]*"([A-Z0-9_]+)"') END AS dispatch_error
      FROM net._http_response ORDER BY created DESC LIMIT 5
  ) h) AS recent_http;
