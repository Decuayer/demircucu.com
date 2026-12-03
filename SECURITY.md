# Security policy

## Supported versions

Only the live site, [www.demircucu.com](https://www.demircucu.com), and the `main` branch it is
deployed from are supported. There are no released versions; fixes go to `main` and are deployed
from there.

## Reporting a vulnerability

Please report security issues privately, not in a public issue or pull request:

1. Open the repository's **Security** tab and choose **Report a vulnerability**
   ([direct link](https://github.com/Decuayer/demircucu.com/security/advisories/new)).
2. Describe the issue, the affected page, endpoint or file, the steps to reproduce it and what
   an attacker could achieve. A minimal proof of concept helps; please do not include real
   visitors' data.

This is a personal project maintained by one person, so responses are best effort. You can
expect an acknowledgement, a discussion of the fix in the private advisory, and credit in the
advisory once it is published, if you want it.

## Scope

In scope: the site and its API routes, the admin panel's authorisation, the GitHub sync and
upload pipelines, and this repository's code and workflows.

Please do not:

- run denial-of-service, load or brute-force tests against the live site (sign-in, registration,
  comments and contact are rate limited, and the site runs on a small plan);
- access, change or delete data that is not yours, or other people's accounts;
- use social engineering or test third-party services (Vercel, Supabase, GitHub) themselves;
  report issues in them to their vendors.

## How the site is protected

The measures, the findings of the security review and their fixes are documented in
[docs/security-review.md](docs/security-review.md). Every change is checked by CodeQL, dependency
review and a secret scan before it can be merged ([docs/branch-protection.md](docs/branch-protection.md)).
