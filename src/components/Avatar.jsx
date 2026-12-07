export default function Avatar({ user, size = 'md', className = '' }) {
  const sizes = { xs: 'h-7 w-7 text-[10px]', sm: 'h-9 w-9 text-xs', md: 'h-11 w-11 text-sm', lg: 'h-16 w-16 text-xl' };
  const label = user?.displayName || user?.display_name || user?.username || '?';
  return (
    <div className={`relative flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-gradient-to-br from-sky-500/30 to-indigo-500/40 font-semibold text-sky-100 ring-1 ring-white/10 ${sizes[size] || sizes.md} ${className}`}>
      {user?.avatarUrl || user?.avatar_url
        ? <img src={user.avatarUrl || user.avatar_url} alt={label} className="h-full w-full object-cover" />
        : label.slice(0, 1).toUpperCase()}
    </div>
  );
}
