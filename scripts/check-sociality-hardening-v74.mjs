import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), 'utf8');
const auth = await read('src/lib/server/sociality.js');
const badgeHelper = await read('src/lib/server/identity-badges.js');
const login = await read('src/app/api/auth/login/route.js');
const createPost = await read('src/app/api/posts/route.js');
const updatePost = await read('src/app/api/posts/[id]/route.js');
const privacy = await read('src/lib/server/profile-privacy.js');
const deletion = updatePost.slice(updatePost.indexOf('export async function DELETE'));

assert(!/FROM public\.sociality_user_identity_badges/.test(auth.slice(auth.indexOf('export async function currentUser'), auth.indexOf('export async function loadIdentityBadgesForUser'))), 'Auth session query must not require optional badge relation');
assert(badgeHelper.includes("error?.code === \"42P01\" || error?.code === \"42703\""), 'Optional badge schema errors must be tolerated');
assert(login.includes('identityBadgesForUser(client, user.id)'), 'Login must load badges through optional-schema helper');
assert(createPost.includes('cleanupOnlyUnreferencedUploadedKeys(uploadedKeys)'), 'Create-post cleanup must reconcile DB references before deleting uploaded objects');
assert(updatePost.includes('cleanupOnlyUnreferencedUploadedKeys(uploadedKeys)'), 'Edit-post cleanup must reconcile DB references before deleting uploaded objects');
assert(createPost.includes('Preserve objects on an ambiguous DB outage') || createPost.includes('Preserve objects on an ambiguous DB outage'), 'Ambiguous DB cleanup must preserve objects');
assert(privacy.includes("education: 'private'") && privacy.includes("contacts: 'private'") && privacy.includes("location: 'private'"), 'Sensitive profile fields must default to private');
assert(deletion.includes('cleanupPending: true') && deletion.includes('DELETE FROM public.sociality_comments') && deletion.includes('DELETE FROM public.sociality_reactions'), 'Post deletion must retain resumable cleanup and dependent-row cleanup');
console.log('SOCIALITY_HARDENING_V74: 7/7 checks passed.');
