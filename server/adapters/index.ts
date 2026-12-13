import type { Marketplace } from '../../src/shared/types';
import { aliexpressAdapter } from './aliexpress';
import { amazonAdapter } from './amazon';
import { ebayAdapter } from './ebay';
import { etsyAdapter } from './etsy';
import { genericAdapter } from './generic';
import { lazadaAdapter } from './lazada';
import { shopeeAdapter } from './shopee';
import { temuAdapter } from './temu';
import { tokopediaAdapter } from './tokopedia';
import type { Adapter } from './types';
import { walmartAdapter } from './walmart';

const ADAPTERS: Partial<Record<Marketplace, Adapter>> = {
  amazon: amazonAdapter,
  shopee: shopeeAdapter,
  lazada: lazadaAdapter,
  aliexpress: aliexpressAdapter,
  temu: temuAdapter,
  tokopedia: tokopediaAdapter,
  ebay: ebayAdapter,
  walmart: walmartAdapter,
  etsy: etsyAdapter,
  generic: genericAdapter,
};

export function getAdapter(m: Marketplace): Adapter {
  return ADAPTERS[m] ?? genericAdapter;
}

export * from './types';
