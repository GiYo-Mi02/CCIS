# Google Wallet: CCIS Student ID pass

Students can add their attendance pass to Google Wallet from **My Account → Profile**. The Wallet pass shows their name, student number, program, and year and section. Its QR code is the same attendance code (`CCIS-PASS-…`) as the pass on the site, so the admin **Ticket Scanner** accepts it with no changes.

## How it works

1. The student presses **Add to Google Wallet**. The button is shown only when `VITE_GOOGLE_WALLET_ENABLED=true`, and never on iPhone or iPad, where Google Wallet does not run.
2. The site calls the Edge Function `google-wallet-pass` with `{ "action": "save" }`.
3. The function does the following:
   - checks the caller's session, and that their profile is approved and not banned,
   - applies a rate limit of 10 requests per hour,
   - writes the student's pass object through the Google Wallet REST API, creating the pass class the first time,
   - returns a signed `https://pay.google.com/gp/v/save/<jwt>` link.
4. The browser opens that link in a new tab, and the student taps **Save**.
5. When a student presses **Regenerate QR**, the site calls `{ "action": "sync" }`. A pass that is already in Google Wallet gets the new QR, because Google pushes the change to the phone. If the student never saved a pass, sync creates nothing.

Files:

| File | Purpose |
| --- | --- |
| `supabase/functions/google-wallet-pass/index.ts` | Edge Function: authentication, rate limit, profile lookup, Google calls |
| `supabase/functions/_shared/google-wallet.ts` | Config parsing, RS256 JWT signing with Web Crypto, pass layout, REST client |
| `src/components/account/GoogleWalletButton.tsx` | The button and its error messages |
| `src/lib/googleWallet.ts` | Calls the function and checks the returned link |
| `public/images/wallet/` | Google's official button artwork and the 660 × 660 pass logo |
| `tests/google-wallet.test.ts` | Unit and contract tests |

IDs:
- The pass class is `<issuer id>.ccis_student_id_v1`.
- Each student's pass object is `<issuer id>.student_<profile uuid>`.

What the pass leaves out:
- **Email.** It is not on the pass.
- **Photo.** Google can only show images from public URLs, so student photos are not used.

No database migration is involved.

## One-time setup

Do these steps signed in with the Google account that owns the **CCIS Student Council** issuer in the Pay & Wallet Console.

### 1. Google Cloud: a service account with a key

1. Open <https://console.cloud.google.com/> and create a project, for example `ccis-wallet`. You can also select an existing project.
2. Go to **APIs & Services → Library**, search for **Google Wallet API**, and click **Enable**.
3. Go to **IAM & Admin → Service Accounts → Create service account**:
   - Name: `ccis-wallet-issuer`.
   - Skip the optional role and user-access steps. The account needs no IAM roles.
4. Open the new service account. Go to **Keys → Add key → Create new key → JSON**, and a `.json` file downloads.
   - Treat this file like a password.
   - Never commit it, email it or paste it in chat.
   - Never put it in `.env.local` or in Vercel. It belongs only in Supabase's Edge Function secrets.
5. Copy the service account's email address. It looks like `ccis-wallet-issuer@<project>.iam.gserviceaccount.com`.

### 2. Pay & Wallet Console: let the service account issue passes

1. Open <https://pay.google.com/business/console> and go to **Users → Invite a user**.
2. Paste the service account email and choose the access level **Developer**. Send the invite. Service accounts are accepted automatically.
3. Note the **Issuer ID** shown on the **Google Wallet API** page, next to "Issuer ID".
4. Check that the **Business profile** is complete: the name and logo.

You don't need to create a pass class in the console, because the function creates it on first use.

### 3. Supabase: secrets

In the Supabase dashboard of the **production** project, go to **Edge Functions → Secrets** and add:

| Name | Value |
| --- | --- |
| `GOOGLE_WALLET_ISSUER_ID` | The numeric Issuer ID from step 2 |
| `GOOGLE_WALLET_SERVICE_ACCOUNT_JSON` | The entire contents of the downloaded `.json` key file, pasted as-is |

`APP_ORIGIN` (the site's address, for example `https://ccis-rose.vercel.app`) must already be set. It also controls which site may open the save link, and the address the pass logo is loaded from.

### 4. Deploy the function

```powershell
npx supabase@2.115.0 functions deploy google-wallet-pass --project-ref <production-project-ref>
```

`verify_jwt = true` is set in `supabase/config.toml`, so the gateway rejects calls that have no session.

Smoke test (expect `401`):

```powershell
curl.exe -s -o NUL -w "%{http_code}" -X POST "https://<production-project-ref>.supabase.co/functions/v1/google-wallet-pass" -H "Content-Type: application/json" -d "{\"action\":\"save\"}"
```

### 5. Turn the button on

In Vercel → Project → Settings → Environment Variables (Production), add `VITE_GOOGLE_WALLET_ENABLED=true`, then redeploy. This flag is not a secret.

## Testing a real pass

1. Sign in on an **Android** phone as an approved student, open **My Account → Profile**, and tap **Add to Google Wallet → Save**. The pass appears in the Google Wallet app.
2. In the admin **Ticket Scanner**, scan the pass's QR for an event. It should show **Let in**, or **Already in** if the student was already checked in.
3. Back on the site, tap **Regenerate QR**. Within a minute or so the Wallet pass shows the new QR. The old QR is now rejected and the new one works.

If Google's save page says the pass is unavailable, the issuer may still be in demo mode. In that case, only accounts listed as test users can save passes. Add test accounts in the Pay & Wallet Console, or request publishing access there.

If the function returns `503 SERVICE_NOT_CONFIGURED`, the function logs list which secret names are missing or malformed. Values are never logged.

## Errors the site shows

| Function answer | Message to the student |
| --- | --- |
| `429 RATE_LIMITED` | Too many tries for now. Wait a while, then try again. |
| `403 FORBIDDEN`, `409 PASS_NOT_ISSUED` | Your pass is not ready for Google Wallet yet. Reload the page and try again. |
| anything else | Google Wallet could not be reached. Try again later. |

## Rollback

Either step below turns the feature off. Neither touches the database.

- Set `VITE_GOOGLE_WALLET_ENABLED=false` (or remove it) in Vercel and redeploy. The button disappears.
- Delete the `google-wallet-pass` function in Supabase. Passes already saved stay in students' Wallets with their last QR, which keeps working until the student regenerates it.

To revoke Google access entirely, delete the service account's key in Google Cloud. You can also remove the service account from the Pay & Wallet Console users.

## Known limits

- **iPhone.** Google Wallet does not run on iPhone, so iPhone users keep using the site pass, PNG or print. An Apple Wallet pass would be a separate project.
- **Name or program changes.** The pass updates the next time the student presses the button or regenerates the QR.
- **Deleted accounts.** Deleting an account does not expire its Wallet pass. Its QR stops working because the profile is gone. A later change could have `delete-user` set the pass to `EXPIRED`.
