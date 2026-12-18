// Author avatar for forum content: the photo, or the name's first letter.
export const ForumAvatar = ({
  name,
  src,
  size = 40,
}: {
  name?: string | null
  src?: string | null
  size?: number
}) => {
  const letter = name?.trim().charAt(0).toUpperCase() ?? 'U'
  if (src)
    return (
      <img
        src={src}
        alt={name ?? 'avatar'}
        className="shrink-0 rounded-full object-cover"
        style={{ width: size, height: size }}
      />
    )
  return (
    <div
      className="flex shrink-0 items-center justify-center rounded-full bg-primary-6 font-semibold text-white"
      style={{ width: size, height: size, fontSize: size * 0.4 }}
    >
      {letter}
    </div>
  )
}
