BEGIN;

-- One short-lived conversation per private chat. Only the bot RPCs can access it.
CREATE TABLE mutiara_private."TelegramSession" (
    chat_id bigint PRIMARY KEY,
    session_data jsonb,
    last_update bigint,
    replies jsonb NOT NULL DEFAULT '[]',
    lease uuid,
    lease_until timestamptz,
    expires_at timestamptz NOT NULL DEFAULT now() + interval '24 hours'
);
CREATE INDEX ON mutiara_private."TelegramSession" (expires_at);
ALTER TABLE mutiara_private."TelegramSession" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON mutiara_private."TelegramSession" FROM PUBLIC, anon, authenticated;

-- Discard a draft when the resident unlinks, changes chat, or loses access.
CREATE FUNCTION mutiara_private.clear_telegram_session() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
    DELETE FROM mutiara_private."TelegramSession" WHERE chat_id = OLD."telegramChatId";
    RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION mutiara_private.clear_telegram_session() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER clear_telegram_session
AFTER DELETE OR UPDATE OF "telegramChatId", "isTelegramLinked", "isActive", "userCategory" ON public."User"
FOR EACH ROW WHEN (OLD."telegramChatId" IS NOT NULL)
EXECUTE FUNCTION mutiara_private.clear_telegram_session();

-- A lease serialises requests across separate Vercel instances. A crashed
-- instance cannot overwrite a newer handler's work after the lease changes.
CREATE FUNCTION public.telegram_claim_update(p_secret text, p_chat_id bigint, p_update_id bigint)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
    s mutiara_private."TelegramSession";
    token uuid := gen_random_uuid();
BEGIN
    PERFORM mutiara_private.require_telegram_bot(p_secret);
    IF p_chat_id = 0 AND p_update_id = 0 THEN RETURN jsonb_build_object('status', 'ready'); END IF;
    DELETE FROM mutiara_private."TelegramSession" WHERE expires_at <= now();
    INSERT INTO mutiara_private."TelegramSession" (chat_id) VALUES (p_chat_id)
    ON CONFLICT DO NOTHING;
    SELECT * INTO STRICT s FROM mutiara_private."TelegramSession" WHERE chat_id = p_chat_id FOR UPDATE;
    IF p_update_id < s.last_update OR (p_update_id = s.last_update AND s.replies = '[]') THEN
        RETURN jsonb_build_object('status', 'done');
    END IF;
    IF s.lease_until > now() THEN RETURN jsonb_build_object('status', 'busy'); END IF;
    UPDATE mutiara_private."TelegramSession" SET lease = token, lease_until = now() + interval '90 seconds',
        expires_at = now() + interval '24 hours' WHERE chat_id = p_chat_id;
    RETURN jsonb_build_object('status', 'claimed', 'lease', token, 'session', s.session_data,
        'lastUpdate', s.last_update, 'replies', s.replies);
END;
$$;

-- Commit the new conversation and unsent messages together before contacting Telegram.
CREATE FUNCTION public.telegram_save_update(p_secret text, p_chat_id bigint, p_lease uuid,
    p_update_id bigint, p_session jsonb, p_replies jsonb, p_release boolean)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
    PERFORM mutiara_private.require_telegram_bot(p_secret);
    UPDATE mutiara_private."TelegramSession"
    -- A null update ID only releases the lease after an error. Never roll back
    -- a checkpoint if its HTTP acknowledgement was lost.
    SET session_data = CASE WHEN p_update_id IS NULL THEN session_data ELSE p_session END,
        last_update = coalesce(p_update_id, last_update),
        replies = CASE WHEN p_update_id IS NULL THEN replies ELSE p_replies END,
        lease = CASE WHEN NOT p_release THEN p_lease END,
        lease_until = CASE WHEN NOT p_release THEN now() + interval '90 seconds' END
    WHERE chat_id = p_chat_id AND lease = p_lease AND lease_until > now();
    IF NOT FOUND THEN RAISE EXCEPTION 'Telegram lease expired'; END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.telegram_claim_update(text,bigint,bigint),
    public.telegram_save_update(text,bigint,uuid,bigint,jsonb,jsonb,boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.telegram_claim_update(text,bigint,bigint),
    public.telegram_save_update(text,bigint,uuid,bigint,jsonb,jsonb,boolean) TO anon;
COMMIT;
