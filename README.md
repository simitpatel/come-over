# Come Over

Party invites without the sign-up. Hosts pick a design, type over it and share a link. Guests reply with a name.

- **No accounts.** Hosts get a private link (`/m/…`), guests get one to change their reply. Links are signed with `APP_SECRET`.
- **Email is optional.** Guests who leave one get a confirmation and the host's updates. Hosts confirm their own address before they can email anyone.
- **Email has a ceiling.** See below.

## Run it

```sh
npm install
npm run dev     # embedded database in .data/, no email
npm test
npm run e2e     # whole flow in headless Chrome, against a fake Resend
```

Copy `.env.example` to `.env.local` to change settings.

## Deploy

Needs `APP_URL`, `APP_SECRET`, `DATABASE_URL` (Postgres), and, for email, `RESEND_API_KEY` and `RESEND_FROM`. Run `DATABASE_URL=… npm run migrate` once, and again after `src/lib/schema.sql` changes.

Never change `APP_SECRET` after launch: every link already sent would stop working.

## The email ceiling

| Setting | Default | Counts |
| --- | --- | --- |
| `EMAIL_CAP_EVENT` | 100 | Everything sent for one invite |
| `EMAIL_CAP_DAY` | 80 | Everything the app sends in a UTC day |
| `EMAIL_CAP_MONTH` | 1500 | Everything the app sends in a UTC month |

Emails are counted before they go out, so simultaneous sends can't overshoot. Updates stop at 80% of the daily and monthly caps, leaving the rest for confirmations. An update that doesn't fit isn't sent at all.

Hosts hear about this only when the update they're writing would come close to a cap or cross it. They can then copy the message for a group chat or add their own Resend key, which is encrypted, used for that invite only and not counted here.

## Adding a design

Add a prompt to `scripts/art.mjs` and run `npm run art -- name` (costs money on fal; the app itself never calls it). Export `public/art/name.jpg` (1440px wide, 4:5) and `name-email.jpg` (2:1), put a static TTF in `fonts/`, register it in `src/lib/fonts.ts` and `scripts/widths.mjs`, run that script, then describe the design in `src/lib/templates.ts`.
