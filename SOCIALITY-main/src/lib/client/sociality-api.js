const DEFAULT_HEADERS = { Accept: "application/json" };

export async function socialityRequest(path, options = {}) {
  // A stalled API must never keep the whole interface waiting forever.
  // Callers can override timeoutMs or provide their own AbortSignal.
  const { timeoutMs = 12000, signal: callerSignal, ...requestOptions } = options;
  const controller = !callerSignal && Number(timeoutMs) > 0 ? new AbortController() : null;
  const timeout = controller ? setTimeout(() => controller.abort(new DOMException("Délai de réponse dépassé.", "TimeoutError")), Number(timeoutMs)) : null;
  const headers = new Headers(requestOptions.headers || {});
  for (const [key, value] of Object.entries(DEFAULT_HEADERS)) {
    if (!headers.has(key)) headers.set(key, value);
  }
  let body = requestOptions.body;
  if (body !== undefined && !(body instanceof FormData) && typeof body !== "string") {
    headers.set("Content-Type", "application/json");
    body = JSON.stringify(body);
  }
  try {
    const response = await fetch(path, {
      ...requestOptions,
      body,
      headers,
      signal: callerSignal || controller?.signal,
      credentials: "same-origin",
      cache: "no-store",
      redirect: "follow",
    });
    const contentType = response.headers.get("content-type") || "";
    const payload = contentType.includes("application/json")
      ? await response.json().catch(() => ({}))
      : { error: await response.text().catch(() => "Réponse serveur illisible.") };
    if (!response.ok || payload?.ok === false) {
      const error = new Error(payload?.error || `La requête a échoué (${response.status}).`);
      error.status = response.status;
      error.code = payload?.code || null;
      error.payload = payload;
      throw error;
    }
    return payload;
  } catch (error) {
    if (error?.name === "AbortError" || error?.name === "TimeoutError") {
      const timeoutError = new Error("Le serveur SOCIALITY met trop de temps à répondre. L'interface reste accessible ; réessaie la synchronisation.");
      timeoutError.code = "SOCIALITY_REQUEST_TIMEOUT";
      timeoutError.cause = error;
      throw timeoutError;
    }
    throw error;
  } finally {
    if (timeout) clearTimeout(timeout);
  }
}

export function mapServerUser(user) {
  if (!user) return null;
  return {
    id: String(user.id),
    name: user.displayName || user.display_name || user.username || "Membre SOCIALITY",
    nickname: "",
    handle: user.username ? `@${String(user.username).replace(/^@/, "")}` : "",
    username: user.username || "",
    email: user.email || "",
    avatar: user.avatarUrl || user.avatar_url || "",
    bannerUrl: user.bannerUrl || user.banner_url || "",
    profileLinks: Array.isArray(user.profileLinks) ? user.profileLinks : [],
    profileSections: Array.isArray(user.profileSections) ? user.profileSections : [],
    profileCustomization: user.profileCustomization || user.profile_customization || null,
    bio: user.bio || "",
    role: user.role || "user",
    status: user.status || "active",
    createdAt: user.createdAt || user.created_at || null,
    isPrivate: user.isPrivate === true || user.is_private === true,
    onboardingCompletedAt: user.onboardingCompletedAt || user.onboarding_completed_at || null,
    onboardingCompleted: user.onboardingCompleted === true || Boolean(user.onboardingCompletedAt || user.onboarding_completed_at),
    accountType: user.accountType || user.account_type || "personal",
    subscriptionTier: user.subscriptionTier || user.subscription_tier || "free",
    verificationStatus: user.verificationStatus || user.verification_status || "none",
    identityBadges: Array.isArray(user.identityBadges) ? user.identityBadges : Array.isArray(user.identity_badges) ? user.identity_badges : [],
  };
}

function relativeTime(value) {
  const date = value ? new Date(value) : new Date();
  if (Number.isNaN(date.getTime())) return "";
  const delta = Math.max(0, Date.now() - date.getTime());
  const minutes = Math.floor(delta / 60000);
  if (minutes < 1) return "À l'instant";
  if (minutes < 60) return `Il y a ${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `Il y a ${hours} h`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `Il y a ${days} j`;
  return new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short" }).format(date);
}

export function mapServerPost(row, currentUserId) {
  const createdAt = row.created_at || row.createdAt || new Date().toISOString();
  const authorId = String(row.author_id || row.authorId || "");
  const username = row.username || row.author_username || "membre";
  const name = row.display_name || row.displayName || username;
  const content = String(row.content || "");
  return {
    id: String(row.id),
    author: {
      id: authorId, username: String(username).replace(/^@/, ""), name, role: row.role || row.author_role || "user",
      handle: `@${String(username).replace(/^@/, "")}`, avatar: row.avatar_url || row.avatarUrl || "",
      accountType: row.account_type || row.accountType || "personal",
      subscriptionTier: row.subscription_tier || row.subscriptionTier || "free",
      verificationStatus: row.verification_status || row.verificationStatus || "none",
      identityBadges: Array.isArray(row.identity_badges) ? row.identity_badges : Array.isArray(row.identityBadges) ? row.identityBadges : [],
    },
    authorId,
    text: content,
    title: content.slice(0, 80) || "Publication",
    category: "Tout",
    time: relativeTime(createdAt),
    createdAt: new Date(createdAt).getTime(),
    likes: Number(row.reactions_count || row.likes || 0),
    likedByMe: row.liked_by_me === true || row.likedByMe === true || Boolean(row.my_reaction),
    savedByMe: row.saved_by_me === true || row.savedByMe === true,
    downloadAllowed: row.download_allowed === true || row.downloadAllowed === true,
    premiumNoWatermarkAllowed: row.premium_no_watermark_allowed === true || row.premiumNoWatermarkAllowed === true,
    shares: Number(row.shares_count || row.shares || 0),
    myReaction: row.my_reaction || row.myReaction || null,
    comments: Number(row.comments_count || row.comments || 0),
    own: Boolean(currentUserId && authorId.trim().toLowerCase() === String(currentUserId).trim().toLowerCase()),
    audience: ({ public: "Public", followers: "Abonnés", close_friends: "Amis proches", private: "Privé" })[String(row.visibility || "public").toLowerCase()] || row.visibility || "Public",
    mediaItems: (Array.isArray(row.media_items) ? row.media_items : Array.isArray(row.mediaItems) ? row.mediaItems : []).map((media) => ({
      id: String(media.id || ""),
      url: media.url || media.media_url || "",
      originalUrl: media.original_url || media.originalUrl || media.url || media.media_url || "",
      compatibleUrl: media.compatible_url || media.compatibleUrl || "",
      processingStatus: media.processing_status || media.processingStatus || "not_requested",
      type: media.mime_type || media.mimeType || (String(media.type || media.media_type || "").toLowerCase() === "video" ? "video/mp4" : "image/jpeg"),
      kind: media.type || media.media_type || (String(media.mime_type || "").startsWith("video/") ? "video" : "image"),
      mimeType: media.mime_type || media.mimeType || "",
      name: media.name || media.file_name || "media",
      sizeBytes: Number(media.size_bytes || media.sizeBytes || 0),
    })),
    mediaType: (Array.isArray(row.media_items) && row.media_items.length ? ((String(row.media_items[0]?.media_type || row.media_items[0]?.type || "").toLowerCase() === "video" || String(row.media_items[0]?.mime_type || row.media_items[0]?.type || "").toLowerCase().startsWith("video/")) ? "video" : "image") : "text"),
    image: (Array.isArray(row.media_items) ? (row.media_items[0]?.compatible_url || row.media_items[0]?.compatibleUrl || row.media_items[0]?.url) : "") || "",
    tags: Array.isArray(row.hashtags) ? row.hashtags : Array.isArray(row.tags) ? row.tags : [],
    mentions: Array.isArray(row.mentions) ? row.mentions : [],
    location: row.location || "",
    category: row.category || "Tout",
    serverBacked: true,
  };
}

export function mapServerStory(row) {
  const createdAt = row.created_at || row.createdAt || new Date().toISOString();
  const username = row.username || "membre";
  const name = row.display_name || row.displayName || username;
  const rawAudience = String(row.audience || "public").toLowerCase();
  const audience = ({ public: "Public", followers: "Abonnés", close_friends: "Amis proches", private: "Privé" })[rawAudience] || "Public";
  return {
    id: String(row.id),
    personId: String(row.author_id || row.authorId || ""),
    authorId: String(row.author_id || row.authorId || ""),
    name,
    displayName: name,
    handle: `@${String(username).replace(/^@/, "")}`,
    avatar: row.avatar_url || row.avatarUrl || "",
    role: row.role || row.author_role || "user",
    accountType: row.account_type || row.accountType || "personal",
    subscriptionTier: row.subscription_tier || row.subscriptionTier || "free",
    verificationStatus: row.verification_status || row.verificationStatus || "none",
    identityBadges: Array.isArray(row.identity_badges) ? row.identity_badges : Array.isArray(row.identityBadges) ? row.identityBadges : [],
    text: String(row.content || ""),
    media: row.media_url || row.mediaUrl || "",
    mediaType: row.media_type || row.mediaType || (row.media_url ? "image" : "text"),
    audio: row.audio_url || row.audioUrl || "",
    audience,
    appearance: row.appearance && typeof row.appearance === "object" ? row.appearance : {},
    interactive: row.interactive && typeof row.interactive === "object" ? row.interactive : {},
    createdAt: new Date(createdAt).getTime(),
    time: relativeTime(createdAt),
    seen: row.seen_by_me === true || row.seenByMe === true,
    isArchived: row.is_archived === true || row.isArchived === true,
    viewsCount: Number(row.views_count || row.viewsCount || 0),
    viewers: [],
    serverBacked: true,
  };
}

export function mapServerConversation(row) {
  const person = Array.isArray(row.participants) ? row.participants[0] : null;
  const rawMembers = Array.isArray(row.members) ? row.members : [];
  const memberProfiles = rawMembers.map((member) => ({
    id: String(member.id),
    userId: String(member.id),
    username: member.username || "",
    name: member.displayName || member.display_name || member.username || "Membre",
    handle: member.username ? `@${member.username}` : "",
    avatar: member.avatarUrl || member.avatar_url || "",
    serverBacked: true,
  }));
  const isGroup = row.conversation_type === "group";
  const last = row.last_message || row.lastMessage || null;
  return {
    id: String(row.id),
    conversationId: String(row.id),
    userId: person?.id ? String(person.id) : "",
    username: person?.username || "",
    name: isGroup ? (row.name || "Groupe") : (person?.displayName || person?.username || "Conversation"),
    description: row.description || "",
    visibility: row.visibility === "invite" ? "Sur invitation" : "Privé",
    createdBy: row.created_by ? String(row.created_by) : "",
    memberIds: memberProfiles.map((member) => member.id),
    memberProfiles,
    members: memberProfiles.length || (isGroup ? 1 : 2),
    handle: isGroup ? `${memberProfiles.length} membres` : (person?.username ? `@${person.username}` : ""),
    avatar: isGroup ? "" : (person?.avatarUrl || ""),
    group: isGroup,
    online: false,
    lastMessage: last?.content || "",
    lastMessageAt: last?.createdAt || null,
    serverBacked: true,
  };
}

export function mapServerMessage(row, currentUserId) {
  const createdAt = row.created_at || row.createdAt || new Date().toISOString();
  const senderId = String(row.sender_id || row.senderId || "");
  return {
    id: String(row.id),
    from: senderId === String(currentUserId) ? "me" : "them",
    senderId,
    text: String(row.content || ""),
    sender: row.sender_display_name || row.sender_username || "",
    senderName: row.sender_display_name || row.sender_username || "",
    senderAvatar: row.sender_avatar_url || "",
    time: new Intl.DateTimeFormat("fr-FR", { hour: "2-digit", minute: "2-digit" }).format(new Date(createdAt)),
    sentAt: new Date(createdAt).getTime(),
    status: "sent",
    read: false,
    attachment: null,
    serverBacked: true,
  };
}
