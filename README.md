# ExamTeq

Educational web platform for primary-school mathematics practice, 11+ preparation and tuition admissions. [ExamTeq website](https://examteq.com/).

## Functionality

- Interactive times-table practice, flashcards and generated arithmetic assessments with timed sessions, marking and printable certificates.
- Tuition enquiries protected by Cloudflare Turnstile, server-side validation and database-backed rate limits. Resend delivers administrator notifications and best-effort acknowledgements.
- Invitation-only accounts, administrator-controlled membership approval and subject-specific access to private PDF resources.

## Architecture

The frontend uses HTML, CSS and native JavaScript modules without a bundler or framework. Supabase provides authentication, PostgreSQL row-level security (RLS), private Storage and an Edge Function written in TypeScript and JavaScript. Netlify hosts the static site and handles the contact form.

| Path | Responsibility |
| --- | --- |
| `*.html`, `*.css` | Pages and layout |
| `js/core/` | Question generation, randomisation, assessment state and preferences |
| `js/features/` | Page controllers and UI |
| `js/services/` | Authentication, enquiries, membership and resource access |
| `supabase/` | Edge Function, migrations, database assertions and invitation template |
| `tests/` | Node.js automated tests |

## Development

Use Node.js 22 or later and Python 3. No npm dependencies are required for the automated tests.

```sh
node --test
python3 -m http.server 8000 --bind 127.0.0.1
```

Open `http://127.0.0.1:8000/`. Production authentication and enquiry submission are disabled on local and preview origins by default. Do not alter committed production configuration to test live services; use a separately configured test environment.

## Verification and operations

The Node test suite covers mathematical invariants, assessment behaviour, auth and membership state, enquiry validation, bot verification and resource access logic. GitHub Actions runs these tests on pushes and pull requests. Live SMTP, Turnstile, Storage and database permissions require separate integration testing; see [release checklist](docs/release-checklist.md) and [member resource administration](docs/member-resources.md).

Supabase public browser configuration is in `js/services/site-config.mjs`. Privileged keys and email/Turnstile secrets belong in the server environment, never in the repository. Private materials belong in restricted Storage, not in Git.
