// Node trusts only its bundled roots by default. Adding the OS's certificates to that default, once at startup,
// covers what doesn't go through an adapter with explicit roots (the update signature checks), so a company proxy
// or a self-hosted service trusted by the OS is trusted here too.
import { getCACertificates, setDefaultCACertificates } from 'node:tls'

import { systemCertificates } from '@desktop/main/adapters/http/trusted-roots.ts'
import type { Logger } from '@signet/kernel'

export const trustSystemCertificates = (logger: Logger): void => {
  const system = systemCertificates()
  try {
    setDefaultCACertificates([
      ...new Set([...getCACertificates('default'), ...system])
    ])
    logger.info('trusting the system certificates too', {
      count: system.length
    })
  } catch (error) {
    logger.warn('could not add the system certificates', { error })
  }
}
