# Community blog

Signed-in users write posts for the same `/blog` list as the site owner. Users' posts are reviewed
before they appear. This document covers the data model and the rules the database enforces
(community phase 1); the services, editor and review screens are added by later phases.

## Data model

| Model / column                             | Meaning                                                                                                 |
| ------------------------------------------ | ------------------------------------------------------------------------------------------------------- |
| `BlogPost.kind`                            | `OWNER` (the owner's bilingual posts) or `COMMUNITY`; set at creation, never derived from a role        |
| `BlogPost.language`                        | `TR` or `EN` for community posts; `NULL` for bilingual owner posts                                      |
| `BlogPost.title*/excerpt*/content*`        | Per language; owner posts fill both, community posts their own language (`BlogPost_language_content`)   |
| `BlogPost.contentJson`                     | TipTap document of a community post; the HTML columns are generated and sanitised from it on the server |
| `BlogPost.status`                          | Lifecycle (below); the only column public reads filter on (`lib/blog/visibility.ts`)                    |
| `BlogPost.published`                       | Legacy flag, kept equal to `status = PUBLISHED` by the `blog_post_status_sync` trigger; dropped later   |
| `BlogPost.authorId`                        | `NULL` after the author's account is deleted with anonymisation ("deleted user")                        |
| `BlogPostRevision`                         | A pending edit of a published community post; the live post changes only on approval                    |
| `MediaFile.scope/ownerId/ownerKey/purpose` | `USER` files belong to one user; content-hash deduplication is per owner key                            |
| `UsageCounter`                             | Daily quota counters per user and metric                                                                |
| `PlatformSettings`                         | One row of limits, editable in the admin panel                                                          |

## Lifecycle

Until a post is first published, its content is edited directly on the `BlogPost` row
(`contentJson`). After that, an edit opens a `BlogPostRevision`; the live post does not change
until a reviewer approves the revision, which copies it onto the post in one transaction. At most
one revision per post is open at a time (enforced by the service under an advisory lock).

### Post

| From                            | To                              | Who                           | Condition                                           |
| ------------------------------- | ------------------------------- | ----------------------------- | --------------------------------------------------- |
| `DRAFT`                         | `PENDING_REVIEW`                | author                        | daily submission quota, pending items limit         |
| `PENDING_REVIEW`                | `DRAFT`                         | author                        | withdrawn before review                             |
| `PENDING_REVIEW`                | `PUBLISHED`                     | `blog.review` permission      | `publishedAt` set                                   |
| `PENDING_REVIEW`                | `CHANGES_REQUESTED`, `REJECTED` | `blog.review` permission      | note or reason required                             |
| `CHANGES_REQUESTED`, `REJECTED` | `PENDING_REVIEW`                | author                        | pending items limit                                 |
| `PUBLISHED`                     | `ARCHIVED`                      | `blog.review` permission      | reason required; open revisions become `SUPERSEDED` |
| `ARCHIVED`                      | `PUBLISHED`                     | admin                         | –                                                   |
| any                             | deleted                         | the author (own posts), admin | –                                                   |

An `ARCHIVED` post cannot be edited by its author; publishing it again is an admin decision.
Owner posts keep the admin form's published switch (`DRAFT` or `PUBLISHED`, no review).

### Revision

| From                | To                              | Who                      | Condition                                    |
| ------------------- | ------------------------------- | ------------------------ | -------------------------------------------- |
| `DRAFT`             | `PENDING_REVIEW`                | author                   | daily revision quota                         |
| `PENDING_REVIEW`    | `APPROVED`                      | `blog.review` permission | copied onto the live post in one transaction |
| `PENDING_REVIEW`    | `CHANGES_REQUESTED`, `REJECTED` | `blog.review` permission | note or reason required                      |
| `CHANGES_REQUESTED` | `PENDING_REVIEW`                | author                   | daily revision quota                         |
| open                | `SUPERSEDED`                    | system                   | the post was archived or deleted             |

On approval, the revision's `tagIds` are checked: tags deleted since the revision was written are
skipped and named in the review note.

## Limits and quotas

Defaults (`PlatformSettings`, editable in the admin panel; every value must be positive):

| Limit                                    | Default                       |
| ---------------------------------------- | ----------------------------- |
| New post submissions per day             | 3                             |
| Posts and revisions pending at once      | 5                             |
| Revision submissions per day             | 10                            |
| Title / excerpt / content (plain text)   | 120 / 300 / 60,000 characters |
| Images per post                          | 15                            |
| Image size                               | 5 MB                          |
| Images per day                           | 30, 50 MB in total            |
| Storage per user                         | 200 MB                        |
| Autosave                                 | at most every 10 seconds      |
| Username change cooldown                 | 30 days                       |
| Unused images offered for clean-up after | 30 days                       |

**The quota day is the Europe/Istanbul calendar day**, computed by the database:
`UsageCounter.day` defaults to `(now() AT TIME ZONE 'Europe/Istanbul')::date`, whatever the time
zone of the server or the session. Daily counters only go up: deleting a post or an image does not
give the quota back. The storage total is the sum of the user's `USER` files of purpose
`CONTENT`; avatars (`AVATAR`) do not count.

## Media isolation

User uploads are `scope = USER` with `ownerId` and `ownerKey` set to the user's id, stored under
`user-content/<userId>/`. Deduplication by content hash is unique per `(ownerKey, contentHash)`,
so the same bytes uploaded by the admin and a user are two rows and two files: a user can never
receive another owner's file through deduplication. `MediaFile_owner_consistency` keeps scope,
owner key and owner in line; a deleted account leaves its files with `ownerId = NULL` (and the
owner key), for the admin clean-up tool.
