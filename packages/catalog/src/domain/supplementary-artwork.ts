// Artwork reviewed into an app release rather than carried by the remotely updated manifest. This exists when a
// catalog app's upstream project publishes no safe raster icon, or when its direct release does not establish a
// trusted GitHub repository for remote icon metadata. Because these entries ship with Signet, they do not give the
// remote manifest a new tracking host and older clients can keep validating catalog/sources.json.
import { normaliseIconUrl } from '@catalog/domain/icon.ts'
import type { CatalogApp } from '@catalog/domain/types.ts'

/** AltStore Classic's official artwork, pinned to the reviewed upstream commit because its release is a pinned direct download. */
export const ALTSTORE_CLASSIC_APP_ICON_URL =
  'https://raw.githubusercontent.com/altstoreio/AltStore/56854e66fef2eac32dad88dcbad1dc131d430e60/AltStore/Resources/Icons.xcassets/Modern/Turquoise.appiconset/AltStore-2.0.png'

/** RetroArch's explicitly CC-licensed branding artwork, pinned to the reviewed retroarch-assets commit because its release is a pinned direct download. */
export const RETROARCH_APP_ICON_URL =
  'https://raw.githubusercontent.com/libretro/retroarch-assets/00f77b6f60ba6143b57997eb9b1f28b62ce314e9/branding/logo.png'

/** ScummVM's explicitly CC-licensed branding artwork, pinned to the reviewed scummvm-media commit because its release is a pinned direct download. */
export const SCUMMVM_APP_ICON_URL =
  'https://raw.githubusercontent.com/scummvm/scummvm-media/3685fcd62e09277e114eb0ef99091a9c55335f00/scummvm_icon_256.png'

/** XeniOS's explicitly CC-licensed repository artwork, pinned to the reviewed commit because its release is a pinned direct download. */
export const XENIOS_APP_ICON_URL =
  'https://raw.githubusercontent.com/xenios-jp/XeniOS/0761cac73829cbb7dc2b85ba4060fe01e6d4bb27/assets/icon/256.png'

/** ARMSX2's official iOS source artwork, pinned to the reviewed install-source commit because the release repository does not publish the raster asset. */
export const ARMSX2_APP_ICON_URL =
  'https://raw.githubusercontent.com/ARMSX2/Armsx2-Repo/ba3bccc005729aad57a9f038b4f96f6068b5358c/assets/icon.png'

/** Play!'s BSD-licensed repository artwork, pinned to the reviewed upstream commit because its release is a pinned direct download. */
export const PLAY_APP_ICON_URL =
  'https://raw.githubusercontent.com/jpd002/Play-/c15873b58aeaa6ae6dd0e2886b6d4804afa9c76d/Source/ui_ios/Resources/icon%402x.png'

/** Delta's official artwork, pinned to the closest public 2.0.1 upstream commit because its release is a pinned direct download. */
export const DELTA_APP_ICON_URL =
  'https://raw.githubusercontent.com/rileytestut/Delta/5739c0abd6ae4c3bcf4d42c3bbf05d843c01cb1c/Resources/Icons.xcassets/Modern/ModernIcon.appiconset/Icon1024.png'

const entries = [
  {
    id: 'altstore-classic',
    bundleId: 'com.rileytestut.AltStore',
    iconUrl: ALTSTORE_CLASSIC_APP_ICON_URL,
    tint: '#76CBB5'
  },
  {
    id: 'retroarch',
    bundleId: 'com.libretro.RetroArchiOS11',
    iconUrl: RETROARCH_APP_ICON_URL,
    tint: '#333333'
  },
  {
    id: 'scummvm',
    bundleId: 'org.scummvm.scummvm',
    iconUrl: SCUMMVM_APP_ICON_URL,
    tint: '#CC6600'
  },
  {
    id: 'xenios',
    bundleId: 'com.xenios.jp',
    iconUrl: XENIOS_APP_ICON_URL,
    tint: '#EAB308'
  },
  {
    id: 'armsx2',
    bundleId: 'com.armsx2.ios',
    iconUrl: ARMSX2_APP_ICON_URL,
    tint: '#1A7BB7'
  },
  {
    id: 'play',
    bundleId: 'com.virtualapplications.play',
    iconUrl: PLAY_APP_ICON_URL,
    tint: '#5267F5'
  },
  {
    id: 'delta',
    bundleId: 'com.rileytestut.Delta',
    iconUrl: DELTA_APP_ICON_URL,
    tint: '#8B28F7'
  }
] as const

const supplementFor = (app: CatalogApp) =>
  entries.find(
    (entry) => entry.id === app.id && entry.bundleId === app.bundleId
  )

/** Catalog apps as the interface should see them: upstream artwork first, release-reviewed supplements second. */
export const withSupplementaryArtwork = (
  apps: readonly CatalogApp[]
): readonly CatalogApp[] =>
  apps.map((app) => {
    const supplement = supplementFor(app)
    if (!supplement || app.iconUrl) return app

    return {
      ...app,
      iconUrl: supplement.iconUrl,
      ...(app.tint ? {} : { tint: supplement.tint })
    }
  })

/** True when `url` is exactly the release-reviewed supplement of an app present in the active catalog. */
export const isSupplementaryIconUrl = (
  apps: readonly CatalogApp[],
  url: string
): boolean => {
  const wanted = normaliseIconUrl(url)
  if (!wanted) return false

  return apps.some((app) => {
    const supplement = supplementFor(app)

    return (
      supplement !== undefined &&
      normaliseIconUrl(supplement.iconUrl) === wanted
    )
  })
}
