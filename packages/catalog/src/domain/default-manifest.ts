import type { Manifest } from '@catalog/domain/types.ts'
// Built-in fallback for when the remote manifest cannot be fetched. Must equal catalog/sources.json (a test checks).

export const DEFAULT_MANIFEST: Manifest = {
  version: 1,
  apps: [
    {
      id: 'sidestore',
      name: 'SideStore',
      bundleId: 'com.SideStore.SideStore',
      kind: 'sidestore',
      license: 'AGPL-3.0',
      iconUrl:
        'https://raw.githubusercontent.com/SideStore/SideStore/main/AltStore/Resources/Icons.xcassets/AppIcon.appiconset/180.png',
      minimumIos: '15.0',
      channels: {
        stable: {
          github: {
            repo: 'SideStore/SideStore',
            asset: 'SideStore.ipa'
          }
        },
        nightly: {
          github: {
            repo: 'SideStore/SideStore',
            tag: 'nightly',
            asset: 'SideStore.ipa'
          }
        }
      }
    },
    {
      id: 'livecontainer-sidestore',
      name: 'LiveContainer + SideStore',
      bundleId: 'com.kdt.livecontainer',
      kind: 'livecontainer-sidestore',
      license: 'AGPL-3.0',
      iconUrl:
        'https://raw.githubusercontent.com/LiveContainer/LiveContainer/main/Resources/Assets.xcassets/AppIcon.appiconset/AppIcon1024.png',
      minimumIos: '15.0',
      channels: {
        stable: {
          github: {
            repo: 'LiveContainer/LiveContainer',
            asset: 'LiveContainer+SideStore.ipa'
          }
        },
        nightly: {
          github: {
            repo: 'LiveContainer/LiveContainer',
            tag: 'nightly',
            asset: 'LiveContainer+SideStore.ipa'
          }
        }
      }
    },
    {
      id: 'livecontainer',
      name: 'LiveContainer',
      bundleId: 'com.kdt.livecontainer',
      kind: 'app',
      license: 'AGPL-3.0',
      iconUrl:
        'https://raw.githubusercontent.com/LiveContainer/LiveContainer/main/Resources/Assets.xcassets/AppIcon.appiconset/AppIcon1024.png',
      minimumIos: '15.0',
      channels: {
        stable: {
          github: {
            repo: 'LiveContainer/LiveContainer',
            asset: 'LiveContainer.ipa'
          }
        }
      }
    },
    {
      id: 'delta',
      name: 'Delta',
      bundleId: 'com.rileytestut.Delta',
      kind: 'app',
      license: 'AGPL-3.0',
      iconUrl:
        'https://raw.githubusercontent.com/rileytestut/Delta/main/Resources/Icons.xcassets/Modern/ModernIcon.appiconset/Icon1024.png',
      minimumIos: '14.0',
      channels: {
        stable: {
          github: {
            repo: 'rileytestut/Delta',
            tag: 'v1.6',
            asset: 'Delta_1_6.ipa'
          },
          sha256:
            '2e41f24f617b2e73618b786efadfd9d27a9c9de119e6576caa4b51dd36c2d07e'
        }
      }
    },
    {
      id: 'ppsspp',
      name: 'PPSSPP',
      bundleId: 'org.ppsspp.ppsspp',
      kind: 'app',
      license: 'GPL-2.0+ / BSD',
      iconUrl:
        'https://raw.githubusercontent.com/hrydgard/ppsspp/master/icons/hicolor/256x256/apps/ppsspp.png',
      minimumIos: '15.0',
      channels: {
        stable: {
          github: {
            repo: 'hrydgard/ppsspp',
            asset: 'PPSSPP-iOS-*.ipa'
          }
        }
      }
    },
    {
      id: 'armsx2',
      name: 'ARMSX2',
      bundleId: 'com.armsx2.ios',
      kind: 'app',
      license: 'GPL-3.0+',
      minimumIos: '17.4',
      channels: {
        stable: {
          github: {
            repo: 'ARMSX2/ARMSX2',
            tagPattern: 'iOSv*',
            asset: 'ARMSX2-iOS-*.ipa'
          }
        }
      }
    },
    {
      id: 'manicemu',
      name: 'Manic EMU',
      bundleId: 'com.aoshuang.manicemu',
      kind: 'app',
      license: 'AGPL-3.0 / GPL cores',
      iconUrl:
        'https://raw.githubusercontent.com/Manic-EMU/ManicEMU/main/ManicEmu/ManicEmu/Resources/Assets.xcassets/AppIcon.appiconset/180.png',
      minimumIos: '15.0',
      channels: {
        stable: {
          github: {
            repo: 'Manic-EMU/ManicEMU',
            asset: 'ManicEMU.*.SideloadJIT.ipa'
          }
        }
      }
    },
    {
      id: 'aidoku',
      name: 'Aidoku',
      bundleId: 'app.aidoku.Aidoku',
      kind: 'app',
      license: 'GPL-3.0',
      iconUrl:
        'https://raw.githubusercontent.com/Aidoku/Aidoku/main/Aidoku/App/Resources/Assets.xcassets/AppIcon.appiconset/180.png',
      minimumIos: '15.0',
      channels: {
        stable: {
          github: {
            repo: 'Aidoku/Aidoku',
            asset: 'Aidoku.ipa'
          }
        }
      }
    },
    {
      id: 'tsumiru',
      name: 'Tsumiru',
      bundleId: 'com.suwayomi.tachideskSorayomi',
      kind: 'app',
      license: 'MPL-2.0',
      iconUrl:
        'https://raw.githubusercontent.com/Suwayomi/Suwayomi-Tsumiru/main/ios/Runner/Assets.xcassets/AppIcon.appiconset/Icon-App-1024x1024%401x.png',
      tint: '#477CD8',
      minimumIos: '15.0',
      channels: {
        stable: {
          github: {
            repo: 'Suwayomi/Suwayomi-Tsumiru',
            asset: 'tsumiru-*-ios.ipa'
          }
        }
      }
    },
    {
      id: 'itorrent',
      name: 'iTorrent',
      bundleId: 'com.xitrix.iTorrent2',
      kind: 'app',
      license: 'MIT',
      iconUrl:
        'https://raw.githubusercontent.com/XITRIX/iTorrent/main/iTorrent/Core/Assets/Assets.xcassets/AppIcons/AppIcon.appiconset/Frame%2018.png',
      minimumIos: '16.0',
      channels: {
        stable: {
          github: {
            repo: 'XITRIX/iTorrent',
            asset: 'iTorrent.ipa'
          }
        }
      }
    },
    {
      id: 'code',
      name: 'Code',
      bundleId: 'thebaselab.VS-Code',
      kind: 'app',
      license: 'MIT',
      minimumIos: '16.0',
      channels: {
        stable: {
          github: {
            repo: 'thebaselab/codeapp',
            asset: 'Code.ipa'
          }
        }
      }
    },
    {
      id: 'bitwarden-authenticator',
      name: 'Bitwarden Authenticator',
      bundleId: 'com.bitwarden.authenticator',
      kind: 'app',
      license: 'GPL-3.0',
      iconUrl:
        'https://raw.githubusercontent.com/bitwarden/ios/main/Authenticator/Application/Support/Assets.xcassets/AppIcon.appiconset/AppIcon.png',
      tint: '#020F66',
      minimumIos: '15.0',
      channels: {
        stable: {
          github: {
            repo: 'bitwarden/ios',
            tagPattern: 'v*-bwa',
            asset: 'com.bitwarden.authenticator-*.ipa.zip'
          }
        }
      }
    },
    {
      id: 'twindesk',
      name: 'TwinDesk',
      bundleId: 'com.twindesk.ios',
      kind: 'app',
      license: 'GPL-3.0',
      iconUrl:
        'https://raw.githubusercontent.com/InukaAsith/TwinDesk/main/ios/TwinDesk/Assets.xcassets/AppIcon.appiconset/icon-1024.png',
      minimumIos: '16.0',
      channels: {
        stable: {
          github: {
            repo: 'InukaAsith/TwinDesk',
            asset: 'TwinDesk.ipa'
          }
        }
      }
    },
    {
      id: 'openscreensharing',
      name: 'Open Screen Sharing',
      bundleId: 'io.nekohasekai.screensharing',
      kind: 'app',
      license: 'GPL-3.0-or-later',
      iconUrl:
        'https://github.com/nekohasekai/open-screen-sharing/releases/download/v1.0.12/icon.png',
      tint: '#edeff0',
      minimumIos: '15.0',
      channels: {
        stable: {
          github: {
            repo: 'nekohasekai/open-screen-sharing',
            asset: 'OpenScreenSharing.ipa'
          }
        }
      }
    },
    {
      id: 'reynard',
      name: 'Reynard',
      bundleId: 'com.minh-ton.Reynard',
      kind: 'app',
      license: 'GPL-3.0 / MPL-2.0',
      iconUrl:
        'https://raw.githubusercontent.com/minh-ton/reynard-browser/main/browser/Reynard/Resources/Assets.xcassets/AppIcon.appiconset/icon-dark.png',
      tint: '#ff3f0a',
      minimumIos: '13.0',
      channels: {
        stable: {
          github: {
            repo: 'minh-ton/reynard-browser',
            asset: 'Reynard.ipa'
          }
        }
      }
    },
    {
      id: 'fladder',
      name: 'Fladder',
      bundleId: 'nl.jknaapen.fladder',
      kind: 'app',
      license: 'GPL-3.0',
      iconUrl:
        'https://raw.githubusercontent.com/DonutWare/Fladder/main/ios/Runner/Assets.xcassets/AppIcon.appiconset/Icon-App-60x60%403x.png',
      minimumIos: '15.0',
      channels: {
        stable: {
          github: {
            repo: 'DonutWare/Fladder',
            asset: 'Fladder-iOS-*.ipa'
          }
        }
      }
    },
    {
      id: 'ish',
      name: 'iSH',
      bundleId: 'app.ish.iSH',
      kind: 'app',
      license: 'GPL-3.0 / GPL-2.0',
      iconUrl:
        'https://raw.githubusercontent.com/ish-app/ish/16d0e33278b6e8797154f3e4433a917f30053b5e/app/Assets.xcassets/AppIcon.appiconset/App%20Store.png',
      tint: '#000000',
      minimumIos: '11.0',
      channels: {
        stable: {
          github: {
            repo: 'ish-app/ish',
            tag: 'builds/494',
            asset: 'iSH.ipa'
          },
          sha256:
            '74b22a209340c5dc6e94975d8c07e4814ae2299dfe0b62cfa22640090d80f36c'
        }
      }
    },
    {
      id: 'linuxrunner',
      name: 'LinuxRunner',
      bundleId: 'dev.linuxrunner.app',
      kind: 'app',
      license: 'GPL-3.0 / GPL-2.0',
      iconUrl:
        'https://raw.githubusercontent.com/mxhm11cr/LinuxRunner/main/app/Assets.xcassets/LinuxRunnerAppIcon.appiconset/App%20Store.png',
      tint: '#162c42',
      minimumIos: '15.0',
      channels: {
        stable: {
          github: {
            repo: 'mxhm11cr/LinuxRunner',
            asset: 'LinuxRunner-*.ipa'
          }
        }
      }
    },
    {
      id: 'andarium',
      name: 'Andarium',
      bundleId: 'com.imxieyi.andarium',
      kind: 'app',
      license: 'GPL-2.0+ / Apache-2.0',
      iconUrl:
        'https://raw.githubusercontent.com/imxieyi/Kernarium/main/sideload/andarium.png',
      tint: '#071211',
      minimumIos: '26.0',
      channels: {
        stable: {
          github: {
            repo: 'imxieyi/Kernarium',
            tagPattern: 'andarium-*',
            asset: 'Andarium-*.ipa'
          }
        }
      }
    },
    {
      id: 'retroarch',
      name: 'RetroArch',
      bundleId: 'com.libretro.RetroArchiOS11',
      kind: 'app',
      license: 'GPL-3.0 / core licenses',
      tint: '#333333',
      minimumIos: '12.0',
      channels: {
        stable: {
          url: 'https://buildbot.libretro.com/stable/1.22.2/apple/ios-arm64/RetroArch.ipa',
          sha256:
            '0e6bc9667a6df42563aed5c9a130386fe4f1d45191ba93935520bfeda7a4e88c',
          size: 461036714,
          version: '1.22.2'
        }
      }
    },
    {
      id: 'scummvm',
      name: 'ScummVM',
      bundleId: 'org.scummvm.scummvm',
      kind: 'app',
      license: 'GPL-3.0',
      minimumIos: '9.0',
      channels: {
        stable: {
          url: 'https://downloads.scummvm.org/frs/scummvm/2026.4.0/scummvm-2026.4.0-ios9-15.5-armv7-arm64-signed.ipa',
          sha256:
            'f2e837993c6f466b55622f9f230cd4b8039e01246fb5824050d26ba54be6df0f',
          size: 148282206,
          version: '2026.4.0'
        }
      }
    },
    {
      id: 'provenance',
      name: 'Provenance',
      bundleId: 'org.provenance-emu.provenance',
      kind: 'app',
      license: 'BSD-like / core licenses',
      iconUrl:
        'https://raw.githubusercontent.com/Provenance-Emu/Provenance/develop/Provenance/Resources/Assets.xcassets/AppIcon.appiconset/iTunesArtwork%402x.png',
      tint: '#8A2BE2',
      minimumIos: '16.0',
      channels: {
        stable: {
          github: {
            repo: 'Provenance-Emu/Provenance',
            asset: 'Provenance-*-iOS.ipa'
          }
        }
      }
    },
    {
      id: 'dolphinios',
      name: 'DolphiniOS',
      bundleId: 'me.oatmealdome.DolphiniOS-njb-patreon-beta',
      kind: 'app',
      license: 'GPL-3.0 / GPL-2.0+',
      iconUrl:
        'https://raw.githubusercontent.com/OatmealDome/dolphin-ios/master/Source/iOS/App/DolphiniOS/Assets.xcassets/AppIconBeta.appiconset/diosyellowbeta.png',
      tint: '#F4D71E',
      minimumIos: '14.0',
      channels: {
        nightly: {
          github: {
            repo: 'OatmealDome/dolphin-ios',
            tag: 'v5.0.0b6',
            asset: 'Non-Jailbroken.ipa'
          },
          sha256:
            '8460c194f0b24ab3a15594e800e1533cb14e90e0aa51527b3609c7ac0f9745c2'
        }
      }
    },
    {
      id: 'vcmi',
      name: 'VCMI',
      bundleId: 'eu.vcmi.vcmiclient',
      kind: 'app',
      license: 'GPL-2.0 or later',
      iconUrl:
        'https://raw.githubusercontent.com/vcmi/vcmi/develop/clientapp/ios/Images.xcassets/AppIcon.appiconset/Icon-App-60x60%403x.png',
      tint: '#A8622A',
      minimumIos: '12.0',
      channels: {
        stable: {
          github: {
            repo: 'vcmi/vcmi',
            asset: 'VCMI-iOS.ipa'
          }
        }
      }
    },
    {
      id: 'xenios',
      name: 'XeniOS',
      bundleId: 'com.xenios.jp',
      kind: 'app',
      license: 'BSD-3-Clause / LGPL-2.1',
      minimumIos: '26.0',
      channels: {
        stable: {
          url: 'https://github.com/xenios-jp/XeniOS/releases/download/release-v2.3.5-build-12326/xenios_ios_iphone_ipad.ipa',
          sha256:
            'd5f30d9cf8d78748fd0ad767f3570744ac98551bcae0ace586cc89d318646fad',
          size: 41_096_850,
          version: '2.3.5'
        }
      }
    },
    {
      id: 'utm',
      name: 'UTM',
      bundleId: 'com.utmapp.UTM',
      kind: 'app',
      license: 'Apache-2.0',
      iconUrl:
        'https://raw.githubusercontent.com/utmapp/UTM/main/Platform/Assets.xcassets/AppIcon.appiconset/icon_60pt%403x.png',
      minimumIos: '15.0',
      channels: {
        stable: {
          github: {
            repo: 'utmapp/UTM',
            asset: 'UTM.ipa'
          }
        }
      }
    },
    {
      id: 'utm-se',
      name: 'UTM SE',
      bundleId: 'com.utmapp.UTM-SE',
      kind: 'app',
      license: 'Apache-2.0',
      iconUrl:
        'https://raw.githubusercontent.com/utmapp/UTM/main/Platform/Assets.xcassets/AppIcon.appiconset/icon_60pt%403x.png',
      minimumIos: '15.0',
      channels: {
        stable: {
          github: {
            repo: 'utmapp/UTM',
            asset: 'UTM-SE.ipa'
          }
        }
      }
    },
    {
      id: 'stikdebug',
      name: 'StikDebug',
      bundleId: 'com.stik.stikdebug',
      kind: 'app',
      license: 'AGPL-3.0',
      iconUrl:
        'https://raw.githubusercontent.com/StikDebug/StikDebug/main/assets/StikDebug_26.icon/Assets/STIKCOIN-10-removebg-preview.png',
      tint: '#19202c',
      minimumIos: '17.4',
      channels: {
        stable: {
          github: {
            repo: 'StikDebug/StikDebug',
            asset: 'StikDebug-*.ipa'
          }
        }
      }
    },
    {
      id: 'feather',
      name: 'Feather',
      bundleId: 'thewonderofyou.Feather',
      kind: 'app',
      license: 'GPL-3.0',
      iconUrl:
        'https://raw.githubusercontent.com/khcrysalis/Feather/main/Feather/Resources/Assets.xcassets/AppIcon.appiconset/feather.png',
      minimumIos: '16.0',
      channels: {
        stable: {
          github: {
            repo: 'khcrysalis/Feather',
            asset: 'Feather.ipa'
          }
        }
      }
    }
  ]
}
