---
"@aws-blocks/core": patch
---

fix(core): grant the handler `s3:ListBucket` on the config bucket

`finalizeConfigRegistry` granted the Lambda handler only `s3:GetObject` on the
config object and no `s3:ListBucket` on the bucket. When the config object is
not visible to the caller — e.g. the `BlocksConfigDeployment` upload hasn't
propagated yet on a fresh deploy — S3 uses the caller's `s3:ListBucket`
permission to decide whether to return `404 NoSuchKey` or `403 AccessDenied`.
Without List, GetObject comes back as a 403 phrased as a *ListBucket* denial
rather than a 404.

The runtime loader (`loadConfigFromS3`) treats 404/`NoSuchKey` as "no config,
proceed with empty" but rethrows any other error, so the missing grant turns a
benign missing-object case into a hard cold-start crash: the handler throws
before any route runs and every request fails with an opaque
`not authorized to perform: s3:ListBucket` error (surfaced to clients as a 502).

Grant `s3:ListBucket` on the bucket alongside the object-scoped `GetObject`,
keeping the not-found path benign and matching how other blocks read buckets
(`bucket.grantRead` → `s3:GetObject*` + `s3:ListBucket`). Adds a CDK regression
test pinning both grants.
