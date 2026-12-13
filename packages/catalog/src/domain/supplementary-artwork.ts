// Artwork reviewed into an app release rather than carried by the remotely updated manifest. This exists when a
// catalog app's upstream project publishes no safe raster icon, or when its direct release does not establish a
// trusted GitHub repository for remote icon metadata. Because these entries ship with Signet, they do not give the
// remote manifest a new tracking host and older clients can keep validating catalog/sources.json.
import { normaliseIconUrl } from '@catalog/domain/icon.ts'
import type { CatalogApp } from '@catalog/domain/types.ts'

/** The official App Store artwork for `thebaselab.VS-Code`, hosted on Apple's static image CDN. */
export const CODE_APP_ICON_URL =
  'https://is1-ssl.mzstatic.com/image/thumb/Purple211/v4/da/18/6d/da186d91-c827-6fbc-ddd0-c2a87f3c5602/Iconv2-0-0-1x_U007epad-0-1-0-sRGB-85-220.png/512x512bb.jpg'

/** RetroArch's official App Store artwork, hosted on Apple's static image CDN and matched to the sideload bundle by app review. */
export const RETROARCH_APP_ICON_URL =
  'https://is1-ssl.mzstatic.com/image/thumb/Purple211/v4/3a/fe/54/3afe5483-a53a-150d-7524-cd1dc40cb915/Default-0-0-1x_U007epad-0-1-85-220.png/512x512bb.jpg'

/** ScummVM's official App Store artwork, hosted on Apple's static image CDN and matched to the sideload bundle by app review. */
export const SCUMMVM_APP_ICON_URL =
  'https://is1-ssl.mzstatic.com/image/thumb/Purple221/v4/dc/09/99/dc0999e9-f4fb-66ec-5b8a-08d63efecd81/AppIcon-0-1x_U007epad-0-11-0-85-220-0.png/512x512bb.jpg'

/** XeniOS's explicitly CC-licensed repository artwork, pinned to the reviewed commit because its release is a pinned direct download. */
export const XENIOS_APP_ICON_URL =
  'https://raw.githubusercontent.com/xenios-jp/XeniOS/0761cac73829cbb7dc2b85ba4060fe01e6d4bb27/assets/icon/256.png'

/** ARMSX2's official iOS source artwork, pinned to the reviewed install-source commit because the release repository does not publish the raster asset. */
export const ARMSX2_APP_ICON_URL =
  'https://raw.githubusercontent.com/ARMSX2/Armsx2-Repo/ba3bccc005729aad57a9f038b4f96f6068b5358c/assets/icon.png'

const entries = [
  {
    id: 'code',
    bundleId: 'thebaselab.VS-Code',
    iconUrl: CODE_APP_ICON_URL,
    tint: '#262626'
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
