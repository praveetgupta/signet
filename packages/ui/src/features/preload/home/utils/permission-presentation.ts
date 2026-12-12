import {
  Activity,
  AudioLines,
  Bell,
  Bluetooth,
  Calendar,
  Camera,
  Eye,
  HeartPulse,
  House,
  Images,
  KeyRound,
  type LucideIcon,
  MapPin,
  Mic,
  Music,
  Radar,
  ScanFace,
  Users,
  Wifi
} from 'lucide-react'

import type { TranslationKey } from '@ui/i18n/setup/types.ts'

const presentation = {
  NSAppleMusicUsageDescription: {
    label: 'preload.access.permission.appleMusic',
    icon: Music
  },
  NSBluetoothAlwaysUsageDescription: {
    label: 'preload.access.permission.bluetooth',
    icon: Bluetooth
  },
  NSBluetoothPeripheralUsageDescription: {
    label: 'preload.access.permission.bluetoothPeripheral',
    icon: Bluetooth
  },
  NSCalendarsFullAccessUsageDescription: {
    label: 'preload.access.permission.calendarsFull',
    icon: Calendar
  },
  NSCalendarsUsageDescription: {
    label: 'preload.access.permission.calendars',
    icon: Calendar
  },
  NSCalendarsWriteOnlyAccessUsageDescription: {
    label: 'preload.access.permission.calendarsWriteOnly',
    icon: Calendar
  },
  NSCameraUsageDescription: {
    label: 'preload.access.permission.camera',
    icon: Camera
  },
  NSContactsUsageDescription: {
    label: 'preload.access.permission.contacts',
    icon: Users
  },
  NSFaceIDUsageDescription: {
    label: 'preload.access.permission.faceId',
    icon: ScanFace
  },
  NSFallDetectionUsageDescription: {
    label: 'preload.access.permission.fallDetection',
    icon: HeartPulse
  },
  NSGKFriendListUsageDescription: {
    label: 'preload.access.permission.gameCenterFriends',
    icon: Users
  },
  NSHealthClinicalHealthRecordsShareUsageDescription: {
    label: 'preload.access.permission.healthRecords',
    icon: HeartPulse
  },
  NSHealthShareUsageDescription: {
    label: 'preload.access.permission.healthShare',
    icon: HeartPulse
  },
  NSHealthUpdateUsageDescription: {
    label: 'preload.access.permission.healthUpdate',
    icon: HeartPulse
  },
  NSHomeKitUsageDescription: {
    label: 'preload.access.permission.homeAccessories',
    icon: House
  },
  NSIdentityUsageDescription: {
    label: 'preload.access.permission.identity',
    icon: KeyRound
  },
  NSLocalNetworkUsageDescription: {
    label: 'preload.access.permission.localNetwork',
    icon: Wifi
  },
  NSLocationAlwaysAndWhenInUseUsageDescription: {
    label: 'preload.access.permission.locationAlwaysAndWhenInUse',
    icon: MapPin
  },
  NSLocationAlwaysUsageDescription: {
    label: 'preload.access.permission.locationAlways',
    icon: MapPin
  },
  NSLocationTemporaryUsageDescriptionDictionary: {
    label: 'preload.access.permission.locationTemporary',
    icon: MapPin
  },
  NSLocationUsageDescription: {
    label: 'preload.access.permission.location',
    icon: MapPin
  },
  NSLocationWhenInUseUsageDescription: {
    label: 'preload.access.permission.locationWhenInUse',
    icon: MapPin
  },
  NSMediaLibraryUsageDescription: {
    label: 'preload.access.permission.mediaLibrary',
    icon: Music
  },
  NSMicrophoneUsageDescription: {
    label: 'preload.access.permission.microphone',
    icon: Mic
  },
  NSMotionUsageDescription: {
    label: 'preload.access.permission.motion',
    icon: Activity
  },
  NSNearbyInteractionAllowOnceUsageDescription: {
    label: 'preload.access.permission.nearbyInteractionOnce',
    icon: Radar
  },
  NSNearbyInteractionUsageDescription: {
    label: 'preload.access.permission.nearbyInteraction',
    icon: Radar
  },
  NSPhotoLibraryAddUsageDescription: {
    label: 'preload.access.permission.photoLibraryAdd',
    icon: Images
  },
  NSPhotoLibraryUsageDescription: {
    label: 'preload.access.permission.photoLibrary',
    icon: Images
  },
  NSRemindersFullAccessUsageDescription: {
    label: 'preload.access.permission.remindersFull',
    icon: Bell
  },
  NSRemindersUsageDescription: {
    label: 'preload.access.permission.reminders',
    icon: Bell
  },
  NSSensorKitUsageDescription: {
    label: 'preload.access.permission.sensorData',
    icon: Activity
  },
  NSSiriUsageDescription: {
    label: 'preload.access.permission.siri',
    icon: AudioLines
  },
  NSSpeechRecognitionUsageDescription: {
    label: 'preload.access.permission.speechRecognition',
    icon: AudioLines
  },
  NSUserTrackingUsageDescription: {
    label: 'preload.access.permission.userTracking',
    icon: Eye
  }
} satisfies Record<string, { label: TranslationKey; icon: LucideIcon }>

/** The icon and plain-language label for a known iOS usage-description key. */
export const permissionPresentation = (key: string) =>
  (presentation as Record<string, { label: TranslationKey; icon: LucideIcon }>)[
    key
  ]
