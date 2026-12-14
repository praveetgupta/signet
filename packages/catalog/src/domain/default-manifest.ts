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
        'https://raw.githubusercontent.com/SideStore/SideStore/7488d5cb2114f5c96145b0c9de2be0f859b1e00a/AltStore/Resources/Icons.xcassets/AppIcon.appiconset/180.png',
      minimumIos: '15.0',
      channels: {
        stable: {
          github: {
            repo: 'SideStore/SideStore',
            tag: '0.7.0-alpha',
            asset: 'SideStore.ipa'
          },
          sha256:
            'e334f86e6ceeab2e0d886c07611246533f474bb18838cf13ebc09ed1f0d622b5'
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
      id: 'altstore-classic',
      name: 'AltStore Classic',
      bundleId: 'com.rileytestut.AltStore',
      kind: 'app',
      license: 'AGPL-3.0',
      minimumIos: '17.4',
      channels: {
        stable: {
          url: 'https://cdn.altstore.io/file/altstore/apps/altstore/2_3_4.ipa',
          sha256:
            '7ca9d0a62155dea2d5c34a6713483a70c50438a6406a05cff1981146c11151ac',
          size: 40_617_151,
          version: '2.3.4'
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
        'https://raw.githubusercontent.com/LiveContainer/LiveContainer/5e25b29094b47cce3112de078d5cf63ac363bb8d/Resources/Assets.xcassets/AppIcon.appiconset/AppIcon1024.png',
      minimumIos: '15.0',
      channels: {
        stable: {
          github: {
            repo: 'LiveContainer/LiveContainer',
            tag: '3.8.0',
            asset: 'LiveContainer+SideStore.ipa'
          },
          sha256:
            '97dc0fd2202fd4460efcab389943b8d5fdbb4988efff76b116b92b84a4662425'
        },
        nightly: {
          github: {
            repo: 'LiveContainer/LiveContainer',
            tag: 'nightly',
            asset: 'LiveContainer+SideStore.ipa'
          }
        }
      },
      compatibility: [
        {
          channel: 'nightly',
          note: 'Upstream calls the fixed stable build outdated; its embedded SideStore predates the sign-in fix.'
        }
      ]
    },
    {
      id: 'livecontainer',
      name: 'LiveContainer',
      bundleId: 'com.kdt.livecontainer',
      kind: 'app',
      license: 'AGPL-3.0',
      iconUrl:
        'https://raw.githubusercontent.com/LiveContainer/LiveContainer/5e25b29094b47cce3112de078d5cf63ac363bb8d/Resources/Assets.xcassets/AppIcon.appiconset/AppIcon1024.png',
      minimumIos: '15.0',
      channels: {
        stable: {
          github: {
            repo: 'LiveContainer/LiveContainer',
            tag: '3.8.0',
            asset: 'LiveContainer.ipa'
          },
          sha256:
            'b6fea95e30083382e29ffef88fa1aaa40b5069e1112e5307d490dab04648bba6'
        }
      }
    },
    {
      id: 'delta',
      name: 'Delta',
      bundleId: 'com.rileytestut.Delta',
      kind: 'app',
      license: 'AGPL-3.0',
      minimumIos: '17.4',
      channels: {
        stable: {
          url: 'https://cdn.altstore.io/file/altstore/apps/delta/2_0_1.ipa',
          sha256:
            '7dd1f22e53d02176d87af9bdb189f770bdf3999e5f0c82e1858f72ef0915cf2f',
          size: 207_457_043,
          version: '2.0.1'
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
        'https://raw.githubusercontent.com/hrydgard/ppsspp/682e8c60970197ea769959c8bc74095b2a4c4d55/icons/hicolor/256x256/apps/ppsspp.png',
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
      id: 'play',
      name: 'Play!',
      bundleId: 'com.virtualapplications.play',
      kind: 'app',
      license: 'BSD-2-Clause',
      minimumIos: '12.2',
      channels: {
        stable: {
          url: 'https://www.purei.org/downloads/play/stable/0.72/Play.ipa',
          sha256:
            '122d3ad6701f335fc1182683616be1419cc1a6e2bef8a9163fd92153f39a1db3',
          size: 3588658,
          version: '0.72'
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
        'https://raw.githubusercontent.com/Aidoku/Aidoku/d30cb17f73b51d6983d6e6d6ff6baf445c02616f/Aidoku/App/Resources/Assets.xcassets/AppIcon.appiconset/180.png',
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
        'https://raw.githubusercontent.com/Suwayomi/Suwayomi-Tsumiru/35630020891ae23c55f412857a06db55e2a9e7e1/ios/Runner/Assets.xcassets/AppIcon.appiconset/Icon-App-1024x1024%401x.png',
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
        'https://raw.githubusercontent.com/XITRIX/iTorrent/e074d455febcf7711a2ff6ba4461179b29f07141/iTorrent/Core/Assets/Assets.xcassets/AppIcons/AppIcon.appiconset/Frame%2018.png',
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
      license: 'MIT / GPL components / runtime licenses',
      extensionsRequired: true,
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
        'https://raw.githubusercontent.com/InukaAsith/TwinDesk/178adf4190e2e6fcb4da6e4e6e8835c9efb0b17f/ios/TwinDesk/Assets.xcassets/AppIcon.appiconset/icon-1024.png',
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
      extensionsRequired: true,
      increasedMemoryLimit: true,
      iconUrl:
        'https://raw.githubusercontent.com/minh-ton/reynard-browser/27412b3a9ddc6fae0ae6e7f784f96ef00d15e43a/browser/Reynard/Resources/Assets.xcassets/AppIcon.appiconset/icon-dark.png',
      tint: '#ff3f0a',
      minimumIos: '17.4',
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
        'https://raw.githubusercontent.com/DonutWare/Fladder/2ff4b3cafb1a5ff40a12e7b57a3ca8b3d9e44bcd/ios/Runner/Assets.xcassets/AppIcon.appiconset/Icon-App-60x60%403x.png',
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
        'https://raw.githubusercontent.com/mxhm11cr/LinuxRunner/f97a5264a55344002222c26d5fa8732aac3c6f6c/app/Assets.xcassets/LinuxRunnerAppIcon.appiconset/App%20Store.png',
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
        'https://raw.githubusercontent.com/imxieyi/Kernarium/66be6aed2249be376ee43760ae4b54e72cc95b9e/sideload/andarium.png',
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
        'https://raw.githubusercontent.com/OatmealDome/dolphin-ios/7cac54161659421ed95c2cd1c0b0746539a4cd38/Source/iOS/App/DolphiniOS/Assets.xcassets/AppIconBeta.appiconset/diosyellowbeta.png',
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
        'https://raw.githubusercontent.com/vcmi/vcmi/8bb5700244c5fb0f300915152e1a874f17d685b7/clientapp/ios/Images.xcassets/AppIcon.appiconset/Icon-App-60x60%403x.png',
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
        'https://raw.githubusercontent.com/utmapp/UTM/3d4b8d8cb1ce93a8b1a9610695c12487685f0c15/Platform/Assets.xcassets/AppIcon.appiconset/icon_60pt%403x.png',
      minimumIos: '15.0',
      channels: {
        stable: {
          github: {
            repo: 'utmapp/UTM',
            tag: 'v5.0.9-2',
            asset: 'UTM.ipa'
          },
          sha256:
            '81a01267b5785e10e868e6ad8a471efa66e267fb8f189fd971c6511a48bcc0c5'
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
        'https://raw.githubusercontent.com/utmapp/UTM/3d4b8d8cb1ce93a8b1a9610695c12487685f0c15/Platform/Assets.xcassets/AppIcon.appiconset/icon_60pt%403x.png',
      minimumIos: '15.0',
      channels: {
        stable: {
          github: {
            repo: 'utmapp/UTM',
            tag: 'v5.0.9-2',
            asset: 'UTM-SE.ipa'
          },
          sha256:
            'cb640d26b6edf710ef2469c05d88b3a19225ff3a3169fa7a966bd2031fe10330'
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
        'https://raw.githubusercontent.com/StikDebug/StikDebug/1a3b13dc7cd593b22dd38f0bdd12447737185e5c/assets/StikDebug_26.icon/Assets/STIKCOIN-10-removebg-preview.png',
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
        'https://raw.githubusercontent.com/claration/feather/dcd33d8483120d6c59cf20add4993e9920c39226/Feather/Resources/Assets.xcassets/AppIcon.appiconset/feather.png',
      minimumIos: '16.0',
      channels: {
        stable: {
          github: {
            repo: 'claration/feather',
            asset: 'Feather.ipa'
          }
        }
      }
    }
  ]
}
