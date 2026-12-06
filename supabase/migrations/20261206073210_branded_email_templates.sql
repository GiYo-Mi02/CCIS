-- Branded email templates.
--
-- Replaces the plain announcement/event email HTML with one shared, table-based
-- layout that follows the website's branding (forest green #123524, gold
-- #FFBC00, cream #FAF7EA) and carries the UMak, CCIS, CCIS Student Council,
-- Computer Society and SIC logos.
--
-- * public.render_branded_email() builds the whole document. Every argument is
--   plain text and is HTML-escaped here, so callers never pass raw HTML.
-- * public.expand_email_outbox() keeps its queueing, locking, retry and
--   idempotency logic unchanged; only the HTML it stores changes.
-- * The send-ticket-email Edge Function calls the renderer through the service
--   role, so every CCIS email shares one layout.
--
-- Logos are served by the website from /images/email/ (content-hashed PNG,
-- about 52 KB in total, cached by mail-client image proxies). PNG is used
-- because Outlook and several webmail clients cannot show WebP.
--
-- Rollback: re-run the CREATE OR REPLACE FUNCTION public.expand_email_outbox
-- block from 20260824121000_email_outbox_and_delivery.sql, then
-- DROP FUNCTION public.render_branded_email(text, text, text, text, jsonb, text, text, text);

CREATE OR REPLACE FUNCTION public.render_branded_email(
  p_kind TEXT,
  p_tag TEXT,
  p_title TEXT,
  p_body TEXT,
  p_details JSONB DEFAULT '[]'::JSONB,
  p_cta_label TEXT DEFAULT 'Open the CCIS Portal',
  p_preheader TEXT DEFAULT NULL,
  p_footer_note TEXT DEFAULT NULL
)
RETURNS TEXT
LANGUAGE plpgsql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $function$
DECLARE
  -- Public website origin. Change it here (in a new migration) when the site
  -- moves to its custom domain; logos and links follow automatically.
  c_origin CONSTANT TEXT := 'https://ccis-rose.vercel.app';
  c_sans CONSTANT TEXT := '''Plus Jakarta Sans'',''Segoe UI'',Helvetica,Arial,sans-serif';
  c_serif CONSTANT TEXT := 'Fraunces,Georgia,''Times New Roman'',serif';
  c_mono CONSTANT TEXT := '''JetBrains Mono'',Consolas,''Courier New'',monospace';
  v_title TEXT := public.html_escape(COALESCE(NULLIF(btrim(p_title), ''), 'CCIS Update'));
  v_kind TEXT := public.html_escape(COALESCE(NULLIF(btrim(p_kind), ''), 'Update'));
  v_tag TEXT := public.html_escape(NULLIF(btrim(COALESCE(p_tag, '')), ''));
  v_preheader TEXT;
  v_footer_note TEXT := public.html_escape(COALESCE(
    NULLIF(btrim(p_footer_note), ''),
    'You are receiving this because you subscribed to CCIS announcement and event emails.'
  ));
  v_details_html TEXT := '';
  v_body_html TEXT := '';
  v_detail JSONB;
  v_index INTEGER := 0;
  v_para TEXT;
  v_org RECORD;
  v_orgs_html TEXT := '';
BEGIN
  v_preheader := public.html_escape(left(regexp_replace(
    COALESCE(NULLIF(btrim(p_preheader), ''), p_body, p_title, ''), '\s+', ' ', 'g'
  ), 140));

  -- Detail rows (date, venue, ticket reference, ...) on a cream panel.
  IF p_details IS NOT NULL AND jsonb_typeof(p_details) = 'array' AND jsonb_array_length(p_details) > 0 THEN
    FOR v_detail IN SELECT value FROM jsonb_array_elements(p_details) LOOP
      CONTINUE WHEN NULLIF(btrim(COALESCE(v_detail ->> 'value', '')), '') IS NULL;
      v_details_html := v_details_html ||
        '<tr><td valign="top" style="padding:13px 8px 13px 20px;' ||
          CASE WHEN v_index > 0 THEN 'border-top:1px solid #ECE6CF;' ELSE '' END ||
          'width:96px;font-family:' || c_mono || ';font-size:11px;line-height:20px;letter-spacing:1.2px;text-transform:uppercase;color:#5E6E64;">' ||
          public.html_escape(COALESCE(v_detail ->> 'label', '')) || '</td>' ||
        '<td valign="top" style="padding:13px 20px 13px 8px;' ||
          CASE WHEN v_index > 0 THEN 'border-top:1px solid #ECE6CF;' ELSE '' END ||
          'font-family:' || c_sans || ';font-size:15px;line-height:20px;font-weight:700;color:#123524;">' ||
          public.html_escape(v_detail ->> 'value') || '</td></tr>';
      v_index := v_index + 1;
    END LOOP;

    IF v_details_html <> '' THEN
      v_details_html :=
        '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#FAF7EA" ' ||
        'style="background-color:#FAF7EA;border:1px solid #ECE6CF;border-radius:16px;border-collapse:separate;margin:0 0 26px;">' ||
        v_details_html || '</table>';
    END IF;
  END IF;

  -- Body: blank lines start a paragraph, single line breaks are kept.
  FOR v_para IN
    SELECT btrim(part, E' \t\n')
    FROM regexp_split_to_table(replace(COALESCE(p_body, ''), E'\r', ''), E'\\n[ \\t]*\\n') AS part
  LOOP
    CONTINUE WHEN v_para = '';
    v_body_html := v_body_html ||
      '<p style="margin:0 0 16px;font-family:' || c_sans || ';font-size:16px;line-height:26px;color:#2A3B31;">' ||
      replace(public.html_escape(v_para), E'\n', '<br>') || '</p>';
  END LOOP;

  -- Student organizations of the college.
  FOR v_org IN
    SELECT *
    FROM (VALUES
      (1, 'ccis-sc.f2910ca4.png', 'CCIS Student Council'),
      (2, 'computer-society.89274833.png', 'Computer Society'),
      (3, 'sic.59441fb9.png', 'Society of Innovative Computing')
    ) AS orgs(sort_order, file_name, org_name)
    ORDER BY sort_order
  LOOP
    v_orgs_html := v_orgs_html ||
      '<td align="center" valign="top" width="33%" style="width:33%;padding:0 4px;">' ||
      '<img src="' || c_origin || '/images/email/' || v_org.file_name || '" width="52" height="52" alt="' || v_org.org_name || ' logo" ' ||
      'style="display:block;margin:0 auto;width:52px;height:52px;border:0;border-radius:50%;">' ||
      '<div style="margin-top:8px;font-family:' || c_sans || ';font-size:11px;line-height:15px;font-weight:600;color:#123524;">' ||
      v_org.org_name || '</div></td>';
  END LOOP;

  RETURN
    '<!doctype html><html lang="en"><head><meta charset="utf-8">' ||
    '<meta name="viewport" content="width=device-width,initial-scale=1">' ||
    '<meta name="x-apple-disable-message-reformatting">' ||
    '<meta name="color-scheme" content="light"><meta name="supported-color-schemes" content="light">' ||
    '<title>' || v_title || '</title>' ||
    '<style>body{margin:0;padding:0;-webkit-text-size-adjust:100%}img{border:0;outline:none;text-decoration:none}' ||
    'a{color:#123524}@media only screen and (max-width:620px){.ccis-px{padding-left:22px!important;padding-right:22px!important}' ||
    '.ccis-h1{font-size:26px!important;line-height:32px!important}.ccis-sub{display:none!important}}</style></head>' ||
    '<body style="margin:0;padding:0;background-color:#FAF7EA;">' ||
    '<div style="display:none;max-height:0;max-width:0;overflow:hidden;opacity:0;mso-hide:all;">' || v_preheader || '</div>' ||
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#FAF7EA" style="background-color:#FAF7EA;">' ||
    '<tr><td align="center" style="padding:32px 12px 36px;">' ||
    '<table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:600px;">' ||

    -- Green band: seals, council name, kind/tag pills and the title.
    '<tr><td class="ccis-px" bgcolor="#123524" style="background-color:#123524;border-radius:24px 24px 0 0;padding:26px 40px 34px;">' ||
      '<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>' ||
        '<td valign="middle" style="padding-right:6px;"><img src="' || c_origin || '/images/email/umak-seal.7323224a.png" width="42" height="42" alt="University of Makati seal" style="display:block;width:42px;height:42px;border:0;"></td>' ||
        '<td valign="middle" style="padding-right:12px;"><img src="' || c_origin || '/images/email/ccis-seal.0dcca278.png" width="42" height="42" alt="College of Computing and Information Sciences seal" style="display:block;width:42px;height:42px;border:0;"></td>' ||
        '<td valign="middle" style="font-family:' || c_sans || ';">' ||
          '<div style="font-size:12px;line-height:16px;font-weight:800;letter-spacing:1.6px;text-transform:uppercase;color:#FAF7EA;">University of Makati</div>' ||
          '<div style="font-size:11px;line-height:15px;color:#B9C8BE;">College of Computing and Information Sciences</div>' ||
        '</td>' ||
      '</tr></table>' ||
      '<div style="height:1px;line-height:1px;font-size:1px;background-color:#2D4F3D;margin:22px 0 24px;">&nbsp;</div>' ||
      '<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>' ||
        '<td bgcolor="#FFBC00" style="background-color:#FFBC00;border-radius:999px;padding:5px 13px;font-family:' || c_mono || ';font-size:11px;line-height:14px;font-weight:700;letter-spacing:1.5px;text-transform:uppercase;color:#123524;">' || v_kind || '</td>' ||
        CASE WHEN v_tag IS NULL THEN '' ELSE
          '<td width="8" style="font-size:0;line-height:0;">&nbsp;</td>' ||
          '<td style="border:1px solid #557563;border-radius:999px;padding:4px 13px;font-family:' || c_mono || ';font-size:11px;line-height:14px;letter-spacing:1.5px;text-transform:uppercase;color:#FAF7EA;">' || v_tag || '</td>'
        END ||
      '</tr></table>' ||
      '<h1 class="ccis-h1" style="margin:18px 0 0;font-family:' || c_serif || ';font-size:32px;line-height:39px;font-weight:700;color:#FFFFFF;">' || v_title || '</h1>' ||
      '<div style="width:56px;height:4px;line-height:4px;font-size:4px;background-color:#FFBC00;border-radius:4px;margin-top:18px;">&nbsp;</div>' ||
    '</td></tr>' ||

    -- White card: details, body and the call to action.
    '<tr><td class="ccis-px" bgcolor="#FFFFFF" style="background-color:#FFFFFF;border:1px solid #E4E5DA;border-top:0;border-radius:0 0 24px 24px;padding:32px 40px 36px;">' ||
      v_details_html ||
      v_body_html ||
      '<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin-top:12px;"><tr>' ||
        '<td bgcolor="#FFBC00" style="background-color:#FFBC00;border-radius:999px;">' ||
          '<a href="' || c_origin || '" target="_blank" style="display:inline-block;padding:14px 28px;font-family:' || c_sans || ';font-size:15px;line-height:18px;font-weight:700;color:#123524;text-decoration:none;border-radius:999px;">' ||
          public.html_escape(COALESCE(NULLIF(btrim(p_cta_label), ''), 'Open the CCIS Portal')) || ' &rarr;</a>' ||
        '</td>' ||
      '</tr></table>' ||
    '</td></tr>' ||

    -- Organizations.
    '<tr><td align="center" style="padding:34px 12px 12px;font-family:' || c_mono || ';font-size:11px;line-height:14px;letter-spacing:1.6px;text-transform:uppercase;color:#5E6E64;">Student organizations of CCIS</td></tr>' ||
    '<tr><td align="center" style="padding:0 0 4px;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:420px;"><tr>' ||
      v_orgs_html ||
    '</tr></table></td></tr>' ||

    -- Footer.
    '<tr><td align="center" style="padding:26px 24px 0;font-family:' || c_sans || ';font-size:12px;line-height:20px;color:#5E6E64;">' ||
      v_footer_note || '<br>' ||
      'Manage your email preferences in your <a href="' || c_origin || '" target="_blank" style="color:#123524;font-weight:700;text-decoration:underline;">CCIS Portal account</a>.<br>' ||
      '<a href="https://web.facebook.com/umakccissc" target="_blank" style="color:#123524;font-weight:600;text-decoration:none;">Facebook</a>' ||
      ' &nbsp;&middot;&nbsp; ' ||
      '<a href="https://www.instagram.com/umakccissc/" target="_blank" style="color:#123524;font-weight:600;text-decoration:none;">Instagram</a>' ||
      '<div style="margin-top:10px;color:#8A968E;">&copy; ' || to_char(now(), 'YYYY') || ' CCIS Student Council &middot; University of Makati</div>' ||
    '</td></tr>' ||

    '</table></td></tr></table></body></html>';
END;
$function$;

REVOKE ALL ON FUNCTION public.render_branded_email(TEXT, TEXT, TEXT, TEXT, JSONB, TEXT, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.render_branded_email(TEXT, TEXT, TEXT, TEXT, JSONB, TEXT, TEXT, TEXT) TO service_role;

CREATE OR REPLACE FUNCTION public.expand_email_outbox(p_limit INTEGER DEFAULT 25)
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_item internal.email_outbox%ROWTYPE;
  v_announcement public.announcements%ROWTYPE;
  v_event public.events%ROWTYPE;
  v_html TEXT;
  v_expanded INTEGER := 0;
BEGIN
  IF p_limit IS NULL OR p_limit < 1 OR p_limit > 100 THEN
    RAISE EXCEPTION 'Invalid outbox expansion limit';
  END IF;

  FOR v_item IN
    SELECT *
    FROM internal.email_outbox
    WHERE status IN ('pending', 'failed') AND attempts < 5
    ORDER BY created_at
    FOR UPDATE SKIP LOCKED
    LIMIT p_limit
  LOOP
    UPDATE internal.email_outbox
    SET status = 'processing', attempts = attempts + 1, error_code = NULL
    WHERE id = v_item.id;

    BEGIN
      IF v_item.event_type = 'announcement_published' THEN
        SELECT * INTO STRICT v_announcement
        FROM public.announcements
        WHERE id = v_item.source_id AND status = 'published';

        v_html := public.render_branded_email(
          'Announcement',
          v_announcement.category,
          v_announcement.title,
          v_announcement.content,
          '[]'::JSONB,
          'Read it on the CCIS Portal',
          NULL,
          NULL
        );

        INSERT INTO public.email_queue (
          profile_id, recipient_email, email_type, subject, html_body, logical_key, provider_idempotency_key
        )
        SELECT
          profiles.id,
          profiles.email,
          'announcement',
          '[Announcement] ' || v_announcement.title,
          v_html,
          'announcement:' || v_announcement.id::TEXT || ':' || profiles.id::TEXT,
          'announcement-' || v_announcement.id::TEXT || '-' || profiles.id::TEXT
        FROM public.profiles AS profiles
        WHERE profiles.subscribe_announcements_events
          AND profiles.status = 'approved'
          AND NOT profiles.banned
          AND profiles.email IS NOT NULL
        ON CONFLICT (logical_key) WHERE logical_key IS NOT NULL DO NOTHING;
      ELSE
        SELECT * INTO STRICT v_event
        FROM public.events
        WHERE id = v_item.source_id;

        v_html := public.render_branded_email(
          'New event',
          NULL,
          v_event.title,
          v_event.description,
          jsonb_build_array(
            jsonb_build_object('label', 'Date', 'value', to_char(v_event.event_date, 'FMDay, FMMonth FMDD, YYYY')),
            jsonb_build_object('label', 'Time', 'value', COALESCE(to_char(v_event.event_time, 'FMHH12:MI AM'), 'To be announced')),
            jsonb_build_object('label', 'Venue', 'value', COALESCE(NULLIF(btrim(v_event.location), ''), 'To be announced'))
          ),
          'View the event and register',
          NULL,
          NULL
        );

        INSERT INTO public.email_queue (
          profile_id, recipient_email, email_type, subject, html_body, logical_key, provider_idempotency_key
        )
        SELECT
          profiles.id,
          profiles.email,
          'event',
          '[New Event] ' || v_event.title,
          v_html,
          'event:' || v_event.id::TEXT || ':' || profiles.id::TEXT,
          'event-' || v_event.id::TEXT || '-' || profiles.id::TEXT
        FROM public.profiles AS profiles
        WHERE profiles.subscribe_announcements_events
          AND profiles.status = 'approved'
          AND NOT profiles.banned
          AND profiles.email IS NOT NULL
        ON CONFLICT (logical_key) WHERE logical_key IS NOT NULL DO NOTHING;
      END IF;

      UPDATE internal.email_outbox
      SET status = 'expanded', processed_at = now(), error_code = NULL
      WHERE id = v_item.id;
      v_expanded := v_expanded + 1;
    EXCEPTION WHEN OTHERS THEN
      UPDATE internal.email_outbox
      SET status = 'failed', error_code = SQLSTATE
      WHERE id = v_item.id;
    END;
  END LOOP;

  RETURN v_expanded;
END;
$function$;

REVOKE ALL ON FUNCTION public.expand_email_outbox(INTEGER) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.expand_email_outbox(INTEGER) TO service_role;
