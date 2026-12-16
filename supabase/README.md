# Setting up the online database (Supabase)

Done once per Supabase project, in the Supabase dashboard. Nothing here needs a terminal.

1. **Create the tables.** SQL Editor → **New query** → paste all of `schema.sql` → **Run**.
   The result says "Routine Tracker tables are ready".
2. **Check the security.** SQL Editor → **New query** → paste all of `check-security.sql` →
   **Run**. The result must say "All security checks passed". If it stops with "Check failed: …",
   don't use the app online yet.
3. **Use your own email sender.** Supabase only lets you change the email text once you send
   through your own email account. Authentication → **Emails** → **SMTP Settings** → turn on
   **Enable custom SMTP**. With Gmail:
   - First create an app password at myaccount.google.com/apppasswords (2-Step Verification
     must be on). Keep it private.
   - Sender email and Username: your Gmail address. Sender name: `Routine Tracker`.
   - Host: `smtp.gmail.com`. Port: `587`. Password: the app password. → **Save**.
4. **Send a code instead of a link.** Authentication → **Emails** → **Templates**. In both
   **Magic Link** and **Confirm signup**, click **Source** next to Body and replace the message
   with:

   ```html
   <h2>Your Routine Tracker code</h2>
   <p>Type this code in the app: <strong>{{ .Token }}</strong></p>
   <p>If you didn't ask for it, you can ignore this email.</p>
   ```

   Set the Subject to `Your Routine Tracker code` and click **Save changes** after each. (A link
   would open the web browser instead of the app on the home screen, and the two keep separate
   data, so the app asks for the code.)
5. **Site URL.** Authentication → **URL Configuration** → Site URL: the app's address (for
   example `https://routine-tracker-jade-five.vercel.app`) → **Save**.

## Keys

The app contains only the project URL and the **publishable** (anon) key, which are public by
design: row-level security decides what each signed-in person can reach. Never put the secret
(service role) key, the database password or the email app password in the app or the repo.

## Limits to know

A personal email account can send a few hundred emails a day, which is plenty for a close
circle. Before sharing the app more widely, switch to a dedicated email service and add
"Delete my account and data" to the app.
