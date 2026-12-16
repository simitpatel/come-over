# Come Over

Party invites without the sign-up. Hosts pick a design, type over it and share a link. Guests reply with a name.

- **No accounts.** Hosts get a private link (`/m/…`), guests get one to change their reply.
- **The links are the keys.** The database can't be read without them. See below.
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

## Bring your own accounts

This repo contains no keys, and nothing in it connects to our site, database or email. To run your own copy online you need your own:

| You provide | Setting | Where from |
| --- | --- | --- |
| Postgres database | `DATABASE_URL` | Any provider, such as Neon |
| Email sending (optional) | `RESEND_API_KEY`, `RESEND_FROM` | A [Resend](https://resend.com) account with a domain you've verified |
| Hosting | none | Vercel, or anywhere that runs Next.js |
| App secret | `APP_SECRET` | Make one: `openssl rand -base64 36` |
| Cleanup secret | `CRON_SECRET` | Make one: `openssl rand -hex 32` |
| Your site's address | `APP_URL` | Your domain |
| Where reports go (optional) | `REPORT_TO` | Your email address |
| New art (optional) | `FAL_KEY`, only for `npm run art` | A [fal](https://fal.ai) account |

To try it on your own computer you need none of these. Put real values in `.env.local` or your host's settings, never in a file you commit. Git ignores every `.env` file except `.env.example`, which must stay blank.

## What whoever runs it can read

Everything people type is encrypted before it's stored, with a key derived from the link. The database keeps a hash to find each invite by, and nothing that opens one. `src/lib/secrets.ts` is the whole scheme, and `tests/core.test.ts` dumps every table to check it.

| | Opens with |
| --- | --- |
| Title, host name, date, place, details, guest names | The invite link |
| Guests' emails and notes, sent updates, the host's email and Resend key | The host link |
| How many replied, what they chose, when, and the day it's deleted | Nothing: not encrypted |

This is encryption at rest, **not end-to-end encryption**. Whoever runs a copy can still:

- read sent emails in their Resend logs (kept about 30 days), including the private links inside them
- see links in short-lived request logs
- change the code to record links as they're used
- check a guessed address against the never-email list

Invites are deleted about 30 days after the event by a daily job. Lost links can't be recovered.

## Deploy

Built for Vercel and any Postgres. Set everything in `.env.example`, then run `DATABASE_URL=… npm run migrate`, and again after `src/lib/schema.sql` changes. `vercel.json` schedules the daily cleanup; elsewhere, call `/api/cleanup` with `Authorization: Bearer $CRON_SECRET`.

Never change or lose `APP_SECRET`. Every existing invite would become unreadable.

Read `src/app/terms` and `src/app/privacy` before you launch. They describe this site, they weren't written by a lawyer, and they should match how you run yours.

## The email ceiling

| Setting | Default | Counts |
| --- | --- | --- |
| `EMAIL_CAP_EVENT` | 100 | Everything sent for one invite |
| `EMAIL_CAP_DAY` | 80 | Everything the app sends in a UTC day |
| `EMAIL_CAP_MONTH` | 1500 | Everything the app sends in a UTC month |

Emails are counted before they go out, so simultaneous sends can't overshoot. Updates stop at 80% of the daily and monthly caps, leaving the rest for confirmations. An update that doesn't fit isn't sent at all.

Hosts hear about this only when the update they're writing would come close to a cap or cross it. They can then copy the message for a group chat or add their own Resend key. It's used for that invite's updates only, and those aren't counted here. Reply confirmations always use the site's key, because the host's key can't be opened without the host link.

## Adding a design

Add a prompt to `scripts/art.mjs` and run `npm run art -- name` (costs money on fal; the app itself never calls it). Export `public/art/name.jpg` (1440px wide, 4:5) and `name-email.jpg` (2:1), put a static TTF in `fonts/`, register it in `src/lib/fonts.ts` and `scripts/widths.mjs`, run that script, then describe the design in `src/lib/templates.ts`.

## Licence

Code: MIT. Fonts: SIL Open Font License, see `fonts/licenses`. The art in `public/art` was generated with fal.
