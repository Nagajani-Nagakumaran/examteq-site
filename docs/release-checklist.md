# Release checklist

## Owner review required before publication

The new public policy pages are working drafts, not a certification of compliance. Confirm the legal controller name and any required business address/registration details, lawful bases (especially children's information), actual retention rules, international transfers and safeguards, provider agreements, cookie/storage inventory and applicable consent or exceptions, and the children's code assessment. Update the privacy/cookie text to reflect those findings. Confirm actual tuition terms, prices, tutor vetting claims, cancellation/refund terms and the safeguarding lead, reporting arrangements and full child-protection policy. The public safeguarding page is a short contact and reporting summary, not a replacement for a centre safeguarding policy. Do not publish unverified claims. Review against ICO and DfE guidance:
- https://ico.org.uk/for-organisations/uk-gdpr-guidance-and-resources/individual-rights/individual-rights/right-to-be-informed/
- https://ico.org.uk/for-organisations/uk-gdpr-guidance-and-resources/childrens-information/children-and-the-uk-gdpr
- https://www.gov.uk/government/publications/keeping-children-safe-in-out-of-school-settings-code-of-practice

## Release procedure

1. Run `node --test`, `git diff --check` and verify the clean development branch. Review local desktop and mobile pages. Check real contact details and published service claims. Never add private timetables or documents to the public repository; earlier published content may remain in history/caches.
2. Verify public signup disabled, production invitation template uses the public site, SMTP configuration, exact auth redirects and private Storage policies. Check migrations and Security Advisor. Remove dummy files through Storage, revoke test allocations and delete only test users after testing. Remove temporary function `submit-booking-test`, its secret `TURNSTILE_TEST_SECRET_KEY` and development Turnstile widget; do not remove production keys or function. Check localhost redirects have been removed.
3. Push development branch, verify GitHub Actions, review PR before merging. Check Netlify publish settings and deploy triggers. Coordinate frontend and `submit-booking` function deployment: the new request schema is incompatible with the old one, so use a maintenance window or staged compatible endpoint and verify both. Preserve rollback options for frontend and backend. Do not expose test folders or keys.
4. Smoke-test production with fictional data: both enquiry types and both emails, invitation and password recovery, approved versus unapproved member access, cross-group file denials and revocation, contact form (Netlify), and maths practice. Remove test records and resources. Do not send genuine invitations until activation is live and verified.
