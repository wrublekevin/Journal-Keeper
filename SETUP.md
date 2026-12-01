# Journal Keeper — setup

About 20 minutes, all on free tiers except a few dollars of Anthropic credit.
You'll create four accounts, paste a few values, and deploy.

## 1. Supabase (database + sign-in)

1. Go to **supabase.com** → sign in with GitHub → **New project**.
   Name it `journal-keeper`, set a strong database password (save it in your password manager), choose a US West region.
2. When the project is ready, open **SQL Editor → New query**, paste the whole of `supabase/schema.sql`, and click **Run**. You should see "Success. No rows returned."
3. Open **Authentication → URL Configuration**:
   - **Site URL**: your Vercel address once you have it (step 3), e.g. `https://journal-keeper.vercel.app`
   - **Redirect URLs**: add the same address.
4. Optional, for testing with friends: **Authentication → Sign In / Providers → Email**. "Confirm email" is on by default (people click a link before their first login). Leave it on unless you want instant sign-up.
5. Open **Project Settings → API** (or the **Connect** button) and copy:
   - **Project URL** → this is `NEXT_PUBLIC_SUPABASE_URL`
   - **anon / publishable key** → this is `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   Never use the `service_role` / secret key in this app.

> Supabase's built-in email sender is rate-limited and meant for testing. Before inviting more than a few people, add your own SMTP sender under **Authentication → Emails → SMTP Settings**.

## 2. Anthropic (Themes summaries)

1. Go to **console.anthropic.com** → add a little credit under **Billing**.
2. **API Keys → Create Key**, name it `journal-keeper`. Copy it: this is `ANTHROPIC_API_KEY`.
3. Optional: set a monthly spend limit under **Limits**.

## 3. GitHub + Vercel (hosting)

1. Create an empty **private** repository on GitHub called `journal-keeper`, and put this project's code in it.
2. Go to **vercel.com** → sign in with GitHub → **Add New → Project** → import `journal-keeper`.
3. Before clicking Deploy, open **Environment Variables** and add:

   | Name | Value |
   |---|---|
   | `NEXT_PUBLIC_SUPABASE_URL` | from step 1.5 |
   | `NEXT_PUBLIC_SUPABASE_ANON_KEY` | from step 1.5 |
   | `ANTHROPIC_API_KEY` | from step 2.2 |

4. Click **Deploy**. When it finishes, copy the address (e.g. `https://journal-keeper.vercel.app`) back into Supabase step 1.3.

## 4. First entry

Open the address → **Create account** → save the recovery key → start writing.

## How the privacy works

- Your password never leaves your browser. Supabase receives a one-way scrambled version of it for sign-in only.
- Entries and summaries are encrypted in your browser before they're saved. The database holds only scrambled text, plus the dates you wrote on and your display settings.
- Themes: when you open a summary, your browser decrypts that period's entries and sends them to Claude for that one request. Nothing is kept on the server; the result is encrypted before it's saved.
- If you forget your password, your recovery key unlocks the journal. If you lose both, no one — including you as the admin — can read the entries.

## Telling friends how their privacy works

Point them to **/privacy** on your site (also linked from sign-up and Settings). It explains, in plain language, what's encrypted, what you as the owner can see (emails, which days they wrote, rough entry length, settings), how the AI features work, and how to turn AI off, export, or delete their account.

For extra reassurance, make the GitHub repository public so anyone technical can read the code, and show friends the **Table Editor → entries** view in Supabase while they write: it's unreadable.

## Running it locally (optional)

```bash
npm install
cp .env.example .env.local   # fill in the values
npm run dev                  # http://localhost:3000
npm test                     # encryption and date tests
```
