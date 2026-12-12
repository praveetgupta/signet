import { PermissionItem } from '@ui/features/preload/home/components/permission-item.tsx'
import type { CapabilityFacts } from '@ui/features/preload/home/utils/capability-facts.ts'

type PermissionListProps = {
  permissions: CapabilityFacts['usageDescriptions']
}

/** Plain-language permission chips, expandable to the exact plist key and app-written explanation. */
export const PermissionList = ({ permissions }: PermissionListProps) => (
  <ul className="flex flex-wrap items-start gap-1.5">
    {permissions.map((permission) => (
      <PermissionItem key={permission.key} permission={permission} />
    ))}
  </ul>
)
