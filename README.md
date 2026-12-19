# Azar Initiative — Our Hands, Our Stories

A Next.js registration and attendance portal for the 19 December 2026 PEGI Community event. It includes a public welcome page, volunteer sign-in, attendee registration, participant attendance with PDF/PNG exports, and admin-only volunteer invitation and account management.

## Run locally

```bash
npm install
npm run dev
```

Without Supabase environment variables, the portal runs in **demo mode**. Demo records stay in this browser's local storage; do not enter real attendee information in demo mode.

## Connect Supabase

1. Create a Supabase project. In **Authentication → Sign in**, disable public email sign-ups so only invited volunteers can create accounts. Enable email/password sign-in and configure SMTP for invitation delivery.
2. Run [`supabase/schema.sql`](supabase/schema.sql) in the Supabase SQL editor.
3. Invite the initial administrator from Supabase Authentication. After they accept the invitation, promote them using the commented SQL statement at the end of `schema.sql`.
4. Copy `.env.example` to `.env.local` and set the project URL, public anon/publishable key, server-only service-role key, and local site URL (`http://localhost:4173`). Never expose the service-role key with a `NEXT_PUBLIC_` prefix.
5. Set the Supabase Auth **Site URL** to `https://azar-initiative.vercel.app` and allow both `https://azar-initiative.vercel.app/**` and `http://localhost:4173/**` as redirect URLs. Invitation redirects use Vercel's production URL in production deployments, the deployment URL for previews, and `NEXT_PUBLIC_SITE_URL` locally. Run `npm run dev -- --port 4173` for local work or deploy the Next.js app over HTTPS.
6. The admin can invite volunteers from **Volunteer Access**. The invitation API verifies the caller's Supabase session and admin role before using the service-role key to send the invite.

If the database was already initialized before the house-address field was added, run [`supabase/migrations/20261217150000_add_house_address.sql`](supabase/migrations/20261217150000_add_house_address.sql) in the Supabase SQL Editor. It adds the new column without changing existing community-area values.

For an existing database, also run [`supabase/migrations/20261219010000_add_attendee_number.sql`](supabase/migrations/20261219010000_add_attendee_number.sql) to assign unique attendee numbers. New registrations show a printable `AZAR001`-style attendee card after saving.

## Access and consent

- Volunteers can register attendees and read the participant roster. They cannot manage staff or update/delete attendee records.
- Admins can read and manage attendee records, invite/deactivate volunteers, and export the roster.
- Data-storage consent is required before saving. Photo/video and interview/audio consent are separate explicit yes/no choices.
- PDF uses the browser print dialog (choose “Save as PDF”). PNG is generated locally by the browser. Exports include only attendee name, age, gender, house address, phone, and attendance status; emergency contacts, support/dietary notes, and consent details are omitted.
- The interview guide's story answers are not part of attendee registration.
