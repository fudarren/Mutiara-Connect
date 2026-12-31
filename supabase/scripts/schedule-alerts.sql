-- Optional for hosted deployments. Enable Cron and pg_net first.
-- Create notification_url and notification_secret in Supabase Vault.
-- The query only calls the portal when the queue has work.
SELECT cron.schedule('dispatch-mutiara-alerts', '10 seconds', $job$
    SELECT net.http_post(
        url := (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'notification_url'),
        headers := jsonb_build_object('Authorization', 'Bearer ' ||
            (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'notification_secret')),
        body := '{}'::jsonb,
        timeout_milliseconds := 30000
    ) WHERE EXISTS (
        SELECT FROM mutiara_private.notification_job WHERE state = 'pending' AND due <= now()
    );
$job$);
