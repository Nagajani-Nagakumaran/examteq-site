# Release checklist

## Owner review required before publication

The owner has confirmed EXAMTEQ LTD (17137482), DBS-checked tutors, director or designated safeguarding lead responsibility, privately agreed tuition fees/cancellation/refunds, no advertising or analytics tracking, and the following retention schedule. These confirmations do not certify legal compliance.

- The owner has authorised use of the publicly listed registered office address in the website legal disclosure. The Terms page now includes the registered office, registered company name, number and jurisdiction. The address was corroborated by public business directories; verify it against the current official Companies House record (https://find-and-update.company-information.service.gov.uk/company/17137482) before publication. The registered office is not identified as a teaching venue. If the two locations coincide, the address cannot be kept confidential by withholding lesson arrangements. Keep lesson times and student information private.
- Review and document lawful bases, including a legitimate interests assessment for children's data, a children's code applicability assessment and any required DPIA. Confirm the actual safeguarding lead, reporting arrangements, full safeguarding policy and separate safeguarding record retention schedule. Check ICO registration/fee obligations.
- Review actual provider contracts, regions, subprocessors and international transfer safeguards before publishing the privacy notice. Provider documentation: https://supabase.com/legal/customer-resources/data-processing-addendum ; https://www.netlify.com/privacy/ ; https://resend.com/legal/dpa/ ; https://www.cloudflare.com/cloudflare-customer-dpa/ . Public documents alone do not establish which terms apply to this account. Include the company mailbox and any external asset providers in the review.
- Audit browser cookies and local storage on the live site, including practice preferences/personal bests, authentication and Turnstile; document the purpose, lifetime and applicable PECR exception or obtain consent before non-exempt storage. No advertising/analytics does not mean no storage. See https://ico.org.uk/for-organisations/direct-marketing-and-privacy-and-electronic-communications/guidance-on-the-use-of-storage-and-access-technologies/ .
- Confirm actual tuition terms and consumer cancellation/refund information before taking payments or enrolments. The public safeguarding page is a short contact and reporting summary, not a replacement for a centre safeguarding policy.

Review against ICO and DfE guidance:
- https://ico.org.uk/for-organisations/uk-gdpr-guidance-and-resources/individual-rights/individual-rights/right-to-be-informed/
- https://ico.org.uk/for-organisations/uk-gdpr-guidance-and-resources/childrens-information/children-and-the-uk-gdpr
- https://www.gov.uk/government/publications/keeping-children-safe-in-out-of-school-settings-code-of-practice

## Retention operations (owner-approved schedule)

No automated deletion job is implemented. Assign an administrator to review records regularly (at least monthly), record closure/end dates and perform deletion when due:

- Unsuccessful enquiries: delete after six months from closure, including relevant mailbox copies, Netlify submissions and service-provider copies where supported, unless a documented exception applies.
- Member accounts: revoke approval when enrolment ends; delete the authentication account within 30 days unless a documented exception applies. Check related allocations and provider logs/backups; handle exceptions and residual copies under the applicable provider retention rules.
- Financial/contract records: retain according to applicable legal requirements and documented dispute needs; safeguarding records follow the separate safeguarding retention policy.
- Practice preferences and personal bests are local to the user's browser and remain until cleared.

Document deletion actions, exceptions and provider retention limitations. Do not promise immediate deletion of copies that cannot be removed on demand.

## Release procedure

1. Run `node --test`, `git diff --check` and verify the clean development branch. Review local desktop and mobile pages. Check real contact details and published service claims. Never add private timetables or documents to the public repository; earlier published content may remain in history/caches.
2. Verify public signup disabled, production invitation template uses the public site, SMTP configuration, exact auth redirects and private Storage policies. Check migrations and Security Advisor. Remove dummy files through Storage, revoke test allocations and delete only test users after testing. Remove temporary function `submit-booking-test`, its secret `TURNSTILE_TEST_SECRET_KEY` and development Turnstile widget; do not remove production keys or function. Check localhost redirects have been removed.
3. Push development branch, verify GitHub Actions, review PR before merging. Check Netlify publish settings and deploy triggers. Coordinate frontend and `submit-booking` function deployment: the new request schema is incompatible with the old one, so use a maintenance window or staged compatible endpoint and verify both. Preserve rollback options for frontend and backend. Do not expose test folders or keys.
4. Smoke-test production with fictional data: both enquiry types and both emails, invitation and password recovery, approved versus unapproved member access, cross-group file denials and revocation, contact form (Netlify), and maths practice. Remove test records and resources. Do not send genuine invitations until activation is live and verified.
