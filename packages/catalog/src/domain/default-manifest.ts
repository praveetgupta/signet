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
      minimumIos: '15.0',
      channels: {
        stable: {
          github: {
            repo: 'LiveContainer/LiveContainer',
            asset: 'LiveContainer+SideStore.ipa'
          },
          mirrors: [
            {
              github: {
                repo: 'LiveContainerMirror/LiveContainer',
                asset: 'LiveContainer+SideStore.ipa'
              }
            }
          ]
        },
        nightly: {
          github: {
            repo: 'LiveContainer/LiveContainer',
            tag: 'nightly',
            asset: 'LiveContainer+SideStore.ipa'
          },
          mirrors: [
            {
              github: {
                repo: 'LiveContainerMirror/LiveContainer',
                tag: 'nightly',
                asset: 'LiveContainer+SideStore.ipa'
              }
            }
          ]
        }
      }
    },
    {
      id: 'livecontainer',
      name: 'LiveContainer',
      bundleId: 'com.kdt.livecontainer',
      kind: 'app',
      license: 'AGPL-3.0',
      minimumIos: '15.0',
      channels: {
        stable: {
          github: {
            repo: 'LiveContainer/LiveContainer',
            asset: 'LiveContainer.ipa'
          },
          mirrors: [
            {
              github: {
                repo: 'LiveContainerMirror/LiveContainer',
                asset: 'LiveContainer.ipa'
              }
            }
          ]
        }
      }
    },
    {
      id: 'delta',
      name: 'Delta',
      bundleId: 'com.rileytestut.Delta',
      kind: 'app',
      license: 'AGPL-3.0',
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
      id: 'manicemu',
      name: 'Manic EMU',
      bundleId: 'com.aoshuang.manicemu',
      kind: 'app',
      license: 'AGPL-3.0 / GPL cores',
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
      id: 'reynard',
      name: 'Reynard',
      bundleId: 'com.minh-ton.Reynard',
      kind: 'app',
      license: 'GPL-3.0 / MPL-2.0',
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
      id: 'utm',
      name: 'UTM',
      bundleId: 'com.utmapp.UTM',
      kind: 'app',
      license: 'Apache-2.0',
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
      id: 'stikdebug',
      name: 'StikDebug',
      bundleId: 'com.stik.stikdebug',
      kind: 'app',
      license: 'AGPL-3.0',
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
