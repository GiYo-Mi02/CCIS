# 🛠️ Handover & Debugging Guide

This guide is designed for the incoming DevCom/Technical officers of the CCIS Student Council. It details local configuration steps, background worker maintenance, and step-by-step troubleshooting instructions.

---

## 💻 1. Local Development Setup

To replicate the development environment:

### Step 1: Install Node.js
Ensure you have **Node.js (v18 or higher)** installed on your machine.

### Step 2: Clone the Codebase & Install Dependencies
```bash
git clone https://github.com/GiYo-Mi02/CCIS.git
cd ccis_website
npm install
```

### Step 3: Set up Local Environment Variables
Create a file named [`.env.local`](file:///c:/Users/gio%20joshua%20gonzales/OneDrive/Desktop/ccis_website/.env.local) in the root of the project.
* **Schema Template**:
  ```env
  VITE_SUPABASE_URL=https://your-supabase-project-id.supabase.co
  VITE_SUPABASE_PUBLISHABLE_KEY=your-supabase-publishable-key
  
  # Credentials below are required for the background Email Worker (if run locally)
  SUPABASE_SECRET_KEY=your-supabase-secret-key
  SMTP_HOST=smtp.gmail.com
  SMTP_PORT=587
  SMTP_USER=your-smtp-user
  SMTP_PASS=your-smtp-app-password
  SMTP_FROM="CCIS Student Council <your-smtp-user>"
  ```

### Step 4: Run the Development Server
```bash
npm run dev
```
This boots up the Vite development server (usually on `http://localhost:3000`) and concurrently starts the local background email processing worker. If its server-only key is missing, Vite stays available and the coordinator reports that local email delivery is disabled.

The browser uses only the publishable key. Never put `SUPABASE_SECRET_KEY` in a `VITE_*` variable or expose it to browser code. Copy a dedicated `sb_secret_...` key from **Supabase Dashboard > Settings > API Keys** into the ignored local file only when the local SMTP worker is needed. Hosted Edge Functions read the platform-provided `SUPABASE_SECRET_KEYS` JSON map instead. Existing Supabase secrets are not rotated by repository changes.

---

## ✉️ 2. Background Email Worker Maintenance

### How it Works
When a student registers, a database trigger inserts an email task queue record. 
1. **Hosted Route**: Supabase Cron invokes `process-email-queue` once per minute using matching `email_worker_secret` values in Vault and the Edge Function environment. The hosted worker delivers through SMTP (nodemailer, port 465 or 587; port 25 is blocked).
2. **Local Daemon Fallback**: The script `email_worker.js` (started by `npm run dev`) polls the queue every 5 seconds and delivers through the locally configured SMTP account. It is optional for ordinary frontend development.

### Troubleshooting Email Delivery
If students report they are not receiving boarding passes:
1. **Verify SMTP credentials and limits**: Authentication failures appear as `SMTP_AUTH_FAILED` or `SMTP_535`. With Gmail use an app password, and note the provider's daily sending limit.
2. **Verify Sender Address**: `SMTP_FROM` must be an address the SMTP account is allowed to send as; many providers rewrite or reject other senders.
3. **Inspect Console Logs**: Check the terminal running `npm run dev`. The background worker outputs detailed logs for every poll and dispatch failure.

---

## 🔧 3. Common Troubleshooting & Debugging Scopes

### A. The "Clock Skew" Auth Failure
* **Symptoms**: User login or database reads fail instantly on a specific computer with vague network errors.
* **Cause**: Supabase uses timed JWT signatures. If the developer's computer clock is out of sync with international UTC time servers by more than a couple of minutes, token validation fails on Supabase.
* **Resolution**:
  1. Open Windows settings $\rightarrow$ *Time & Language* $\rightarrow$ *Date & Time*.
  2. Click **Sync Now** to update the local computer clock.

### B. Giving a New Account Admin Permissions
To promote a user to administrator:
* **Option A (SQL Editor)**: Execute this SQL script in Supabase:
  ```sql
  UPDATE public.profiles 
  SET role = 'devcom_head' 
  WHERE email = 'student_email@umak.edu.ph';
  ```
* **Option B (Database Trigger)**: Simply complete registration. Any account updated to `devcom_head` automatically propagates structural administrative permissions to the user auth metadata.

### C. Altering Tables & Changing Column Values
If you add columns (such as the historical `term` column in the officers table):
1. Write and test your SQL patch in the Supabase SQL editor first.
2. Run `npm run build` locally after updating types.
3. Ensure TypeScript interfaces in [database.ts](file:///c:/Users/gio%20joshua%20gonzales/OneDrive/Desktop/ccis_website/src/types/database.ts) are updated to avoid build compilation errors.

---

## 🎓 4. Handover Recommendations
* **Database Backup**: Set up daily backups in the Supabase Console settings.
* **Github Repositories**: Grant access to incoming technical officers by inviting them as collaborators to the official CCIS Github organization.
* **Domain Policies**: Never remove the domain gate trigger `check_profile_email_domain` unless explicitly requested by the college dean, as it protects student database directories from external spam registrations.
