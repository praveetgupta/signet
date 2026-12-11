import { iconColors } from '@ui/components/utils/icon-colors.ts'

type AppIconProps = {
  name: string
  size?: 'sm' | 'md'
  /** The app's colour from its source (`#rrggbb`); without one, a colour picked by name. */
  tint?: string | undefined
  /** A validated raster icon as a data URL; absent or null while loading or unavailable. */
  image?: string | null | undefined
}

/** An app's validated icon, or its first letter on a tile in its colour when no safe icon is available. */
export const AppIcon = ({ name, size = 'md', tint, image }: AppIconProps) => {
  const sizeClasses = size === 'sm' ? 'size-7 text-sm' : 'size-9'
  const colors = iconColors(name, tint)

  if (image) {
    return (
      <span
        aria-hidden="true"
        className={`shrink-0 rounded-lg bg-cover bg-center ${size === 'sm' ? 'size-7' : 'size-9'}`}
        style={{ ...colors, backgroundImage: `url(${image})` }}
      />
    )
  }

  return (
    <span
      aria-hidden="true"
      className={`grid shrink-0 place-items-center rounded-lg font-semibold ${sizeClasses}`}
      style={colors}
    >
      {name.trim().charAt(0).toUpperCase() || '?'}
    </span>
  )
}
