import { defineEventHandler } from 'h3';
import { getVapidConfig } from '../../../../utils/web-push';

export interface VapidPublicKeyResponse {
  enabled: boolean;
  publicKey: string | null;
}

export default defineEventHandler((): VapidPublicKeyResponse => {
  const config = getVapidConfig();
  return {
    enabled: config.isConfigured,
    publicKey: config.isConfigured ? config.publicKey : null,
  };
});
