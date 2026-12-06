const PUBLIC_DEFAULTS = Object.freeze({
  display_name: 'public', username: 'public', avatar: 'public', banner: 'public',
  bio: 'public', account_type: 'public', links: 'public', stats: 'public',
  followers_list: 'public', following_list: 'public', posts: 'public',
  education: 'private', profession: 'private', location: 'private', contacts: 'private', activity: 'private',
});

export const PROFILE_PRIVACY_FIELDS = Object.freeze(Object.keys(PUBLIC_DEFAULTS));
export const PROFILE_VISIBILITIES = Object.freeze(['public', 'followers', 'friends', 'private']);

function buildContext(viewerId, ownerId, settings, viewerFollows, ownerFollows) {
  const isOwner = Boolean(viewerId && String(viewerId) === String(ownerId));
  const visibility = { ...PUBLIC_DEFAULTS };
  for (const [field, level] of Object.entries(settings || {})) {
    if (PROFILE_PRIVACY_FIELDS.includes(field) && PROFILE_VISIBILITIES.includes(level)) visibility[field] = level;
  }
  const follows = viewerFollows === true;
  const followedBy = ownerFollows === true;
  const isFriend = follows && followedBy;
  return {
    visibility, isOwner, viewerFollows: follows, ownerFollows: followedBy,
    canView(field) {
      if (isOwner) return true;
      const level = visibility[field] || 'private';
      if (level === 'public') return true;
      if (level === 'followers') return follows;
      if (level === 'friends') return isFriend;
      return false;
    },
  };
}

export async function getProfilePrivacyContexts(client, viewerId, ownerIds) {
  const ids = [...new Set((Array.isArray(ownerIds) ? ownerIds : [ownerIds])
    .filter((id) => id !== null && id !== undefined && String(id).length)
    .map(String))];
  if (!ids.length) return new Map();
  let result;
  try {
    result = await client.query(
      `SELECT u.id::text AS owner_id,
         COALESCE((SELECT json_object_agg(p.field_key,p.visibility)
                     FROM public.sociality_profile_field_privacy p WHERE p.user_id::text=u.id::text AND p.field_key IS NOT NULL AND p.visibility IS NOT NULL), '{}'::json) AS settings,
         CASE WHEN $1='' THEN FALSE ELSE EXISTS (
           SELECT 1 FROM public.sociality_follows f WHERE f.follower_id::text=$1 AND f.following_id::text=u.id::text
         ) END AS viewer_follows,
         CASE WHEN $1='' THEN FALSE ELSE EXISTS (
           SELECT 1 FROM public.sociality_follows f WHERE f.follower_id::text=u.id::text AND f.following_id::text=$1
         ) END AS owner_follows
       FROM public.sociality_users u WHERE u.id::text=ANY($2::text[])`,
      [String(viewerId || ''), ids],
    );
  } catch (error) {
    // Field-level privacy metadata is an extension, not an authentication
    // prerequisite. When its relation/columns are not migrated yet, fall back
    // to the conservative in-code defaults (personal fields stay private;
    // follower-only fields stay hidden from non-followers).
    if (error?.code !== '42P01' && error?.code !== '42703') throw error;
    console.warn('SOCIALITY_PROFILE_PRIVACY_SCHEMA_FALLBACK', {
      code: error.code,
      relation: error.table || null,
      column: error.column || null,
    });
    return new Map(ids.map((ownerId) => [
      String(ownerId),
      buildContext(viewerId, ownerId, {}, false, false),
    ]));
  }
  const contexts = new Map();
  for (const row of result.rows) {
    contexts.set(String(row.owner_id), buildContext(viewerId, row.owner_id, row.settings, row.viewer_follows, row.owner_follows));
  }
  return contexts;
}

export async function getProfilePrivacyContext(client, viewerId, ownerId) {
  const contexts = await getProfilePrivacyContexts(client, viewerId, [ownerId]);
  return contexts.get(String(ownerId)) || buildContext(viewerId, ownerId, {}, false, false);
}

export function redactProfilePerson(row, privacy) {
  if (!row || !privacy) return row;
  const safeUsername = privacy.canView('username') ? (row.username || '') : 'membre_prive';
  const displayName = privacy.canView('display_name') ? (row.display_name || safeUsername) : safeUsername;
  return {
    ...row,
    username: safeUsername,
    display_name: displayName,
    displayName,
    avatar_url: privacy.canView('avatar') ? (row.avatar_url || '') : '',
    avatarUrl: privacy.canView('avatar') ? (row.avatarUrl || row.avatar_url || '') : '',
    bio: privacy.canView('bio') ? (row.bio || '') : '',
    profile_banner_media_id: privacy.canView('banner') ? row.profile_banner_media_id : null,
    profile_links: privacy.canView('links') ? (row.profile_links || []) : [],
    account_type: privacy.canView('account_type') ? (row.account_type || 'personal') : 'personal',
    posts_count: privacy.canView('stats') ? row.posts_count : null,
    followers_count: privacy.canView('stats') ? row.followers_count : null,
    following_count: privacy.canView('stats') ? row.following_count : null,
    education: privacy.canView('education') ? (row.education ?? row.school ?? row.school_name ?? null) : null,
    school: privacy.canView('education') ? (row.school ?? row.education ?? row.school_name ?? null) : null,
    school_name: privacy.canView('education') ? (row.school_name ?? row.school ?? row.education ?? null) : null,
    profession: privacy.canView('profession') ? (row.profession ?? row.occupation ?? row.job_title ?? null) : null,
    occupation: privacy.canView('profession') ? (row.occupation ?? row.profession ?? row.job_title ?? null) : null,
    job_title: privacy.canView('profession') ? (row.job_title ?? row.profession ?? row.occupation ?? null) : null,
    location: privacy.canView('location') ? (row.location ?? row.city ?? row.country ?? null) : null,
    city: privacy.canView('location') ? (row.city ?? row.location ?? null) : null,
    country: privacy.canView('location') ? (row.country ?? row.location ?? null) : null,
    email: privacy.canView('contacts') ? (row.email ?? null) : null,
    phone: privacy.canView('contacts') ? (row.phone ?? row.phone_number ?? null) : null,
    phone_number: privacy.canView('contacts') ? (row.phone_number ?? row.phone ?? null) : null,
    is_online: privacy.canView('activity') ? row.is_online : null,
    last_seen_at: privacy.canView('activity') ? row.last_seen_at : null,
    handle: safeUsername ? `@${safeUsername}` : '',
  };
}

export function redactProfileRow(row, privacy) {
  return redactProfilePerson(row, privacy);
}

export function profilePrivacyPublicDefaults() {
  return { ...PUBLIC_DEFAULTS };
}
