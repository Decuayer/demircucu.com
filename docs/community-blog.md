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

## Services

`lib/blog/community.ts` holds every rule; the actions in `app/actions/community-blog.ts` only
authenticate, parse and call it.

- **Who:** writing needs a signed-in user with a confirmed e-mail address, finished onboarding
  and no ban; reviewing needs `blog.review` (moderators, admins); republishing an archived post
  needs `content.manage` (admins). An author deletes their own post in any status.
- **Ownership:** every operation locks the post row (`SELECT ... FOR UPDATE`) and checks that it
  is the author's community post. Someone else's post, or one of the owner's own posts, answers
  `notFound` exactly like a missing one.
- **Content:** a TipTap document validated against an allow-list (`lib/blog/content.ts`):
  headings 2-4, paragraphs, lists, quotes, code blocks, links (http, https, mailto), the author's
  own images, hard breaks and rules. The HTML is rendered on the server
  (`@tiptap/static-renderer`) and sanitised; every link gets `target="_blank"` and
  `rel="nofollow ugc noopener noreferrer"`. HTML from the browser is never accepted.
- **Checks on save:** title, excerpt and text within the limits; images and cover from the author's
  own uploads; at most the image limit; tags from the existing, visible tags only (at most 10).
  Autosave is refused more often than the autosave interval and is not recorded in the audit log.
- **Checks on submit:** title, excerpt and text present, every image with alternative text, the
  pending items limit, and the daily quota. A first submission counts as a new post; a
  resubmission after review counts as a revision submission.
- **Slugs:** the title's slug plus a random suffix, set at creation; only an admin changes it.
- **Audit:** every step is recorded (`blog_post.draft_created`, `submitted`, `approved`,
  `revision_*`...); review notes are the record's reason.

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

## Images

Uploads and images added by URL share one path (`lib/media/user-media.ts`):

1. **Bytes:** the type comes from the magic bytes. Only JPEG, PNG, WebP, GIF and AVIF are
   accepted; SVG never is, because it can carry scripts. Images over 40 megapixels are refused
   before they are decoded (decompression bombs). The same 40 MP limit applies to admin uploads.
2. **Processing:** every image is re-encoded to WebP, at most 2000 px wide (never enlarged),
   without EXIF, GPS or any other metadata. Animation is kept for GIF and WebP. Width, height and
   a blur placeholder are stored for `next/image`.
3. **Storage:** `user-content/<userId>/<sha256 of the original>.webp`. The same bytes uploaded
   twice by one user are stored once (no second quota charge). Uploaded by two owners, they are
   stored twice: deduplication never crosses owners.
4. **Quota:** one transaction holds a per-user advisory lock, checks the limits, adds to the daily
   counters, creates the `MediaFile` row and writes the audit record. Two parallel requests
   cannot both take the last free slot; a test runs ten uploads against a limit of four. Refused
   uploads leave nothing in storage.

### Endpoints

| Endpoint                    | Purpose                                                                        |
| --------------------------- | ------------------------------------------------------------------------------ |
| `POST /api/me/media/sign`   | One-time upload URL for `incoming/<userId>.<uuid>` (precheck of type and size) |
| `POST /api/me/media`        | Completes an upload issued to this user; the incoming object is always removed |
| `POST /api/me/media/import` | Adds an image from a URL (SSRF guard below)                                    |
| `GET /api/me/media`         | The user's own images and quota usage, for the image picker                    |

All of them require a signed-in user with a confirmed e-mail address, finished onboarding and no
ban (the requirements for writing posts). Every endpoint is rate limited per user, and the
mutating ones accept same-origin requests only.

### Images from a URL (SSRF guard)

`lib/net/safe-fetch.ts` downloads on the server and never lets a URL reach our own network:

- https only, on the default port, with no credentials in the URL;
- no cookies or credentials are sent;
- every address the host resolves to must be public. Refused ranges: private, loopback,
  link-local (including `169.254.169.254`), CGNAT, multicast, reserved and documentation, for
  IPv4 and IPv6, including IPv4 addresses inside IPv6 (mapped, NAT64, 6to4);
- the check runs inside the socket's own DNS lookup, so the connected address is the checked one
  (no DNS rebinding);
- at most three redirects, each target checked again;
- a 5 s connect timeout and a 15 s total timeout;
- the body is cut off at the size limit (the declared length is not trusted);
- the declared content type must be one of the image types, and the bytes are checked again by
  the pipeline.

The image is stored like an upload and charged to the same quota. The original URL is kept in
`MediaFile.originUrl` for the record and never rendered.

### Provider avatars

On a social sign-in, a profile without an avatar gets the provider's picture
(`user_metadata.avatar_url` or `picture`). It is imported after the response through the same
guard and pipeline, is not charged to the quota, and a failure never affects the sign-in.

## Media isolation

User uploads are `scope = USER` with `ownerId` and `ownerKey` set to the user's id, stored under
`user-content/<userId>/`. Deduplication by content hash is unique per `(ownerKey, contentHash)`,
so the same bytes uploaded by the admin and a user are two rows and two files: a user can never
receive another owner's file through deduplication. `MediaFile_owner_consistency` keeps scope,
owner key and owner in line; a deleted account leaves its files with `ownerId = NULL` (and the
owner key), for the admin clean-up tool.

- A user's listing, lookup by id and upload completion all filter on the user's own owner key: an
  admin file or another user's file looks exactly like a missing one.
- The admin editor's image picker shows the admin library only. The admin media list shows every
  file and can be filtered by scope and owner.
- **Clean-up:** user images older than `PlatformSettings.unusedImageAgeDays` (30 days) that
  nothing references (no post or revision cover, avatar or rich-text usage) are listed for the
  admin. They are deleted only for the ids the admin confirms (`deleteUnusedUserImages`), each
  with an audit record; nothing is deleted automatically.

## Screens

**Writer** (`/<locale>/profile/posts`, part of the account settings):

- **My posts:** the author's posts filtered by status (`?status=`), the editors' notes, the latest
  revision's state, and the quota usage (submissions and revisions today, items in review, images
  today, storage), each with a meter.
- **Editor** (`/profile/posts/new`, `/profile/posts/<id>`): language (new posts only), title and
  summary with counters, cover and content images from the author's own library or an upload
  (`ImagePicker`; alternative text is required for content images), existing tags only (at most
  10), the content in TipTap with the restricted set the server accepts
  (`components/community/writer-editor.tsx`: headings 2-4, lists, quotes, code, https / mailto
  links, images, rules), a preview tab, word count and reading time. Autosave a few seconds
  after the last change (`autosaveMinIntervalSeconds`; the server refuses faster saves with
  `autosaveTooSoon`, which the editor ignores), a status line, the unsaved-changes warning and a
  checklist (title, summary, content, alternative texts, limits) before "Submit".
- A published post opens read-only with "Start editing", which opens a revision; the live post
  stays as it is until the revision is approved. Items in review can be withdrawn to edit again.
- **Tour:** five steps (title, toolbar, content, status, submit) as Base UI popovers anchored to
  the element they explain; keyboard reachable, Escape or "Skip" ends it. It opens once
  (`Profile.editorTourCompletedAt`) and again from the help button. A short writing guide stays
  at the bottom of the editor.

**Reader** (`/blog`):

- Community posts show the author's public name and avatar (`getPublicDisplayName`; no full
  name with the username preference) and a language badge; owner posts the site owner.
- Filters in the URL: source (`?from=owner|community`), author (`?author=<username>`) and tag. The
  list stays prerendered; filters apply in the browser.
- A community post is written in one language: on the other locale's page its title, summary
  and body carry `lang`, a note names the language, canonical and hreflang point to the post's
  own language, and `BlogPosting` names the author as a Person with a link to their posts.

**Reviewers** (`/admin/blog/review`, `blog.review`: admins and moderators):

- The queue: new posts and revisions waiting for review, filtered by kind and language, oldest
  first by default.
- One post: a new post as it would be published, or the open revision next to the live version
  with a word diff of title, summary and text (`<del>` / `<ins>`, `lib/blog/review.ts` with
  `diff`) and a preview. Decisions: approve, request changes, reject (a note to the author is
  required for these, sent by e-mail), unpublish; admins also republish, delete and open the full
  editor.
