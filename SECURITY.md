# Security policy

## Reporting a vulnerability

Please **do not open a public issue** for security problems. Use GitHub's private
reporting instead: **Security → Report a vulnerability** on this repository. Include steps to
reproduce and the impact you expect. You should get a reply within a week.

## Scope

The parts that matter most are the scanning server's network code:

- `server/lib/ssrf.ts` blocks requests to private, loopback and link-local addresses, and
  re-checks every redirect hop.
- `GET /api/image` limits size and content type before it proxies an image.
- The upload endpoints limit file size and accept images only.

Bypasses of these protections are in scope. Stores blocking automated requests is expected
behaviour and is not a vulnerability.

## Secrets

The project needs no API keys. Never commit `.env` files or credentials; `.gitignore` already
excludes `.env`.
