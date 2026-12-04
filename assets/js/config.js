/**
 * ZeroLogin (zerologin.in) — Central Configuration (100% Supabase Backend)
 */

export const CONFIG = Object.freeze({
  appName: 'ZeroLogin',
  domain: 'zerologin.in',
  tagline: 'Share anything. Anywhere.',
  version: '2.0.0',
  phaseLabel: 'zerologin.in',

  storage: Object.freeze({
    sessionUnlockPrefix: 'zerologin_unlocked_',
  }),

  supabase: Object.freeze({
    enabled: true,
    // Replace these with your Supabase Project URL and Anon Key from Supabase Dashboard -> Settings -> API
    url: 'https://xnfcnjqddxhgwcbxsyac.supabase.co',
    anonKey: 'sb_publishable_J0N4AB--0dTBiFdqWYaoPA_5DpAlhJ6',
    bucket: 'zerologin-files',
    autoPurgeHours: 24,
  }),

  limits: Object.freeze({
    maxFileSizeBytes: 20 * 1024 * 1024, // 20 MB
    maxRoomStorageBytes: 100 * 1024 * 1024, // 100 MB (5 files x 20 MB)
    maxFilesPerRoom: 5,
    roomNameMinLength: 3,
    roomNameMaxLength: 30,
    roomNamePattern: /^[a-zA-Z0-9-]+$/,
  }),

  expiration: Object.freeze({
    durationsMinutes: [10, 30, 60, 120, 300],
    defaultDurationMinutes: 60,
    urgentThresholdMs: 60 * 1000,
    autoPurgeAfterHours: 24,
  }),

  allowedTypes: Object.freeze({
    allowAnyFileType: true,
    maxTextLength: 100000,
    mimePrefixes: ['image/', 'audio/', 'video/', 'text/'],
    exactMimes: [
      'application/pdf',
      'application/zip',
      'application/x-zip-compressed',
      'application/json',
      'application/msword',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'application/vnd.ms-excel',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'application/vnd.ms-powerpoint',
      'application/vnd.openxmlformats-officedocument.presentationml.presentation',
      'application/rtf',
    ],
    extensions: [
      'png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp', 'ico',
      'pdf', 'txt', 'md', 'csv', 'json', 'log',
      'zip',
      'doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx', 'rtf',
      'mp3', 'wav', 'ogg', 'm4a', 'flac',
      'mp4', 'webm', 'mov', 'avi',
    ],
    blockedExtensions: [],
  }),

  theme: Object.freeze({
    mode: 'dark',
    accentColor: '#10b981',
  }),

  features: Object.freeze({
    enableWebShare: true,
    enableQrCodes: true,
    simulateUploadProgress: false,
  }),

  adsense: Object.freeze({
    enabled: false,
    approved: false,
    showLayoutPlaceholders: false,
    publisherId: 'ca-pub-XXXXXXXXXXXXXXXX',
    enableAutoAds: true, // Enables Google AdSense Auto Ads (Vignette, Anchor, Side Rails, In-Page) once approved
    enableStickyAnchor: true, // Non-intrusive dismissible bottom anchor banner
    enableSideRails: true, // Wide-desktop (>=1440px) non-overlapping left & right vertical skycrapers
    slots: Object.freeze({
      // Homepage slots (Display, In-Feed, In-Article, Multiplex, Anchor, Side Rails)
      homepageHeroBanner: '0000000001',
      homepageMidDisplay: '0000000002',
      homepageInFeed: '0000000003',
      homepageInArticle: '0000000004',
      homepageMultiplex: '0000000005',
      // Room page slots (Sidebar Square/Vertical, Below Contents Display, Bottom Multiplex)
      roomSidebarTop: '0000000006',
      roomContentMid: '0000000007',
      roomBottom: '0000000008',
      // Create & Expired page slots
      createTopBanner: '0000000009',
      createBottomMultiplex: '0000000010',
      expiredCenterDisplay: '0000000011',
      expiredBottomMultiplex: '0000000012',
      // Global non-intrusive Sticky Bottom Anchor & Desktop Side Rails
      globalBottomAnchor: '0000000013',
      desktopRailLeft: '0000000014',
      desktopRailRight: '0000000015',
    }),
  }),
});
