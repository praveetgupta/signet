import type { LookupAddress, LookupAllOptions } from 'node:dns'
import { promises as dns } from 'node:dns'
import { isIP, type LookupFunction } from 'node:net'

import ipaddr from 'ipaddr.js'

// eslint-disable-next-line sonarjs/no-hardcoded-ip -- the NAT64 well-known prefix is a protocol constant
const NAT64_WELL_KNOWN = ipaddr.IPv6.parse('64:ff9b::')
const NAT64_WELL_KNOWN_BITS = 96

/**
 * Whether a resolved address is safe for a renderer-controlled public download. This is intentionally stricter than
 * "not private": documentation, transition, benchmarking, multicast and other special-use ranges are refused too.
 * The well-known NAT64 prefix is allowed only when its embedded IPv4 address is itself public, so IPv6-only networks
 * can still reach IPv4-only release hosts.
 */
export const isPublicIp = (value: string): boolean => {
  if (!ipaddr.isValid(value)) return false
  const address = ipaddr.parse(value)

  if (address instanceof ipaddr.IPv4) return address.range() === 'unicast'
  if (address.isIPv4MappedAddress())
    return isPublicIp(address.toIPv4Address().toString())
  if (address.range() === 'unicast') return true
  if (
    address.range() === 'rfc6052' &&
    address.match(NAT64_WELL_KNOWN, NAT64_WELL_KNOWN_BITS)
  ) {
    return isPublicIp(address.toByteArray().slice(-4).join('.'))
  }
  return false
}

/** The IP literal in a URL hostname, without IPv6 brackets; undefined for a DNS name. */
export const urlIpLiteral = (hostname: string): string | undefined => {
  const value =
    hostname.startsWith('[') && hostname.endsWith(']')
      ? hostname.slice(1, -1)
      : hostname

  return isIP(value) === 0 ? undefined : value
}

const LOCAL_HOST =
  /^(?:localhost|.*\.localhost|.*\.local|.*\.internal|.*\.lan|.*\.home\.arpa)\.?$/i

/**
 * Whether a host is public-looking enough to guard against DNS rebinding. Explicit local names, single-label
 * intranet names and non-public IP literals stay unfiltered so a user-hosted anisette server keeps working.
 */
export const isPublicNetworkHost = (hostname: string): boolean => {
  const literal = urlIpLiteral(hostname)
  if (literal !== undefined) return isPublicIp(literal)
  const name = hostname.toLowerCase()

  return name.includes('.') && !LOCAL_HOST.test(name)
}

type LookupAll = (
  hostname: string,
  options: LookupAllOptions
) => Promise<LookupAddress[]>

const systemLookupAll: LookupAll = (hostname, options) =>
  dns.lookup(hostname, options) as Promise<LookupAddress[]>

/** A DNS lookup that keeps only public addresses, preserving the resolver's order among the remaining answers. */
export const createPublicLookup = (
  lookupAddresses: LookupAll = systemLookupAll
): LookupFunction => {
  return (hostname, options, callback) => {
    const allOptions: LookupAllOptions = { ...options, all: true }
    void lookupAddresses(hostname, allOptions).then(
      (addresses) => {
        const publicAddresses = addresses.filter(({ address }) =>
          isPublicIp(address)
        )
        const [first] = publicAddresses
        if (first === undefined) {
          const failure = new Error(
            `refused ${hostname}: no public IP address`
          ) as NodeJS.ErrnoException
          failure.code = 'EHOSTUNREACH'
          callback(failure, [])
          return
        }
        if (options.all) {
          callback(null, publicAddresses)
          return
        }
        callback(null, first.address, first.family)
      },
      (error: NodeJS.ErrnoException) => callback(error, [])
    )
  }
}

export const publicLookup: LookupFunction = createPublicLookup()
