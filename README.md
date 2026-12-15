# ExamTeq

**Nagajani Nagakumaran** | Full-stack web development

An educational web platform for primary-school mathematics, 11+ preparation and tuition admissions, integrating algorithmically generated assessments, interactive learning tools and access-controlled educational resources.

[**Live platform**](https://examteq.com/) · [**Release v2.0.0**](https://github.com/Nagajani-Nagakumaran/examteq-site/tree/v2.0.0)

## Software engineering

- **Algorithm development:** Implemented mathematical question-generation algorithms, constrained distractor generation and seeded randomisation for reproducible assessments.
- **Frontend development:** Developed responsive, interactive interfaces using HTML, CSS and native JavaScript, including timed assessments, automatic marking, flashcards and printable certificates.
- **Software architecture:** Refactored the codebase into independent modules separating mathematical algorithms, assessment state, interface logic and external service integrations.
- **Backend engineering:** Implemented serverless request processing using TypeScript and JavaScript through Supabase Edge Functions, integrating input validation, rate limiting, bot verification and automated email delivery.
- **Database engineering:** Designed PostgreSQL schemas, relational constraints, database migrations and row-level security policies for membership management and educational resource allocation.
- **Authentication and access control:** Implemented invitation-only account activation, server-side membership approval, authenticated file downloads and subject-specific resource permissions.

## Testing and validation

Developed a suite of **118 automated tests**, all passing at release v2.0.0, covering mathematical correctness, application state, interface behaviour, authentication and backend request processing.

- Validated arithmetic correctness across 10,000 seeded expressions.
- Tested distractor uniqueness, algorithm termination and reproducible question generation.
- Verified assessment timing, scoring and state transitions.
- Tested invalid requests, authentication failures and unauthorised resource access.
- Conducted database security assertions and live integration testing to verify membership revocation, protected downloads and email delivery.

Continuous integration is implemented through GitHub Actions, with automated testing on pushes and pull requests.

## Deployment and infrastructure

The frontend is hosted on Netlify with continuous deployment from GitHub. Supabase provides PostgreSQL, authentication, private object storage and serverless backend processing. Cloudflare Turnstile protects public enquiry submissions, with Resend handling transactional email delivery.

## Technical skills

**Programming:** JavaScript, TypeScript, SQL, HTML, CSS

**Software engineering:** Modular architecture, algorithm design, asynchronous programming, state management, API integration, debugging and automated testing

**Backend and security:** PostgreSQL, relational database design, row-level security, authentication, authorisation, serverless functions and input validation

**Development and deployment:** Git, GitHub Actions, Node.js, Supabase, Netlify and continuous integration/deployment

## Documentation

- [Member resource administration](docs/member-resources.md)
- [Release and deployment checklist](docs/release-checklist.md)
