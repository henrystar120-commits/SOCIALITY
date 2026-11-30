---
name: neon-object-storage
description: Use when configuring Neon Object Storage buckets or implementing persistent uploads and reads for SOCIALITY avatars, banners, post photos/videos, Stories, audio, or other user media.
---

# Neon Object Storage for SOCIALITY

Official upstream skill: https://github.com/neondatabase/agent-skills/blob/main/skills/neon-object-storage/SKILL.md
Official docs: https://neon.com/docs/storage/overview.md

## Preconditions and architecture

- Confirm the Neon project's region before provisioning: Object Storage is currently available in `aws-us-east-2`, `aws-us-east-1`, `aws-eu-central-1`, and `aws-ap-southeast-1`.
- Keep the application hosted on Vercel. Neon Object Storage stores user-generated files; it is not a replacement for full-stack application hosting.
- Use a private bucket for account media, private posts, and Stories unless a specific asset is intentionally public. Private buckets require authenticated access for every operation.
- Store object keys and media metadata in PostgreSQL; store binary file contents in the bucket. Do not store raw media bytes in PostgreSQL as the default upload path.
- Keep the existing authentication and authorization model. A user must not read, replace, or delete another user's private media.

## Configuration

- Neon bucket declarations belong in the existing `neon.ts` `buckets` map. Read and preserve that file before editing; do not replace it wholesale.
- Use `neon config status` and `neon config plan` before `neon deploy`. Only apply the changes the user has approved.
- Neon injects branch-scoped AWS-compatible variables: `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `AWS_ENDPOINT_URL_S3`, and `AWS_REGION`. Keep them server-side and out of Git/client bundles.
- Object Storage requires S3 path-style addressing and SigV4. If using the AWS SDK directly, set `forcePathStyle: true`.
- The Files SDK is the recommended higher-level interface: `files-sdk` with its `neon` adapter plus `@aws-sdk/client-s3`, `@aws-sdk/s3-presigned-post`, and `@aws-sdk/s3-request-presigner` peer dependencies.

## Upload/read pattern

1. Authenticate the user on the server and authorize the requested operation.
2. Validate MIME type by content signature, file size, and allowed media class; do not trust only the browser-provided MIME type.
3. Generate a non-guessable object key scoped to the user and media purpose (for example `avatars/<user-id>/<uuid>.<ext>`). Use a new key for replacements rather than overwriting a cached key.
4. Upload bytes to the private bucket and verify the operation succeeded.
5. In a transaction, create/update the PostgreSQL media row with owner, bucket key, content type, size, checksum, purpose, and timestamps. Do not return success if the object upload or database write fails; clean up an orphaned object on a failed database commit where safe.
6. On reads, check ownership/privacy first, then return a short-lived presigned URL or proxy the object through an authenticated server route.
7. On delete, authorize ownership, delete the object, and then update the database consistently. Add reconciliation for orphaned rows/objects.
8. Test persistence after reload and a new authenticated session. Test access denial for another account.

## Caching and privacy

- For private objects, use presigned URLs with short expiry; do not expose storage credentials to the browser.
- For intentionally public media, consider a CDN and explicit `Cache-Control` headers. Use versioned object keys and update the database pointer for replacements.
- Never make a bucket public merely to make private posts or Stories display.
