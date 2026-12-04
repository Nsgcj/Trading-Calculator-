// v1 recorded clicks even when sync was unavailable. Never treat it as upload consent.
export const LEGACY_SYNC_OWNER_KEY = 'risk-desk-sync-owner-v1';
export const SYNC_OWNER_KEY = 'risk-desk-sync-owner-v2';
export const SYNC_CONSENT_HEADER = 'x-riskdesk-sync-consent';
export const SYNC_CONSENT_VERSION = '2';
