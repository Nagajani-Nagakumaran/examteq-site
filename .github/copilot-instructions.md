# ExamTeq development

Maintain the static HTML/CSS frontend and native JS modules; do not add a framework or bundler without an explicit need. Keep mathematical logic in `js/core`, browser controllers in `js/features` and external service access in `js/services`. Run `node --test` before committing. Preview via a local HTTP server, not file URLs.

Do not place private lesson schedules, pupil data, PDFs or privileged credentials in Git. Public registration stays disabled; membership and private Storage permissions are enforced server-side. Keep production integration disabled outside approved origins. Database changes require new migrations and permission assertions; live integration checks are separate from Node tests. See `docs/release-checklist.md` and `docs/member-resources.md`.
