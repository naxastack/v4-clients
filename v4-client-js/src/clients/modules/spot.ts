import { Data } from '../types';
import RestClient from './rest';

const NAXA_CHANNELS = new Set([
  'naxa_spot_account',
  'naxa_btc_account',
  'naxa_projection_sync',
]);

const NAXA_SPOT_MARKET_CHANNELS = new Set([
  'naxa_spot_orderbook',
  'naxa_spot_trades',
  'naxa_spot_candles',
]);

export const NAXA_SPOT_CANDLE_RESOLUTIONS = [
  '1MIN',
  '5MINS',
  '15MINS',
  '30MINS',
  '1HOUR',
  '4HOURS',
  '1DAY',
] as const;

export type NaxaSpotCandleResolution = typeof NAXA_SPOT_CANDLE_RESOLUTIONS[number];

export type NaxaPage = {
  limit?: string;
  cursor?: string;
  targetHeight?: string;
};

export type NaxaAccountScope = NaxaPage & {
  chainId: string;
  owner: string;
  number: string;
};

export type NaxaBtcOwnerScope = NaxaPage & {
  chainId: string;
  owner: string;
  view?: 'state' | 'events';
};

export type NaxaDepositOutpoint = NaxaPage & {
  chainId: string;
  genesisHash: string;
  txid: string;
  vout: string;
  view?: 'state' | 'events';
};

export type NaxaWithdrawalRequest = NaxaPage & {
  chainId: string;
  requestId: string;
  view?: 'state' | 'events';
};

export type NaxaCatalogScope = {
  chainId: string;
  clobPairId: string;
};

export type NaxaSyncScope = {
  chainId: string;
  targetHeight?: string;
};

export type NaxaSpotMarketScope = {
  chainId: string;
  clobPairId: string;
  limit?: string;
  targetHeight?: string;
};

export type NaxaSpotTradeScope = NaxaSpotMarketScope & {
  cursor?: string;
};

export type NaxaSpotCandleScope = NaxaSpotMarketScope & {
  resolution: NaxaSpotCandleResolution;
  start?: string;
  end?: string;
};

type ScopeRecord = Record<string, string | undefined>;

function rejectExtra(scope: object, forbidden: string[]): void {
  const record = scope as ScopeRecord;
  for (const key of forbidden) {
    if (record[key] !== undefined) {
      throw new Error(`spot scope cannot include ${key}`);
    }
  }
}

function withPage(base: Record<string, string>, page: NaxaPage): Record<string, string> {
  const params: Record<string, string> = { ...base };
  if (page.limit !== undefined) params.limit = page.limit;
  if (page.cursor !== undefined) params.cursor = page.cursor;
  if (page.targetHeight !== undefined) params.targetHeight = page.targetHeight;
  return params;
}

function withView(
  params: Record<string, string>,
  view: 'state' | 'events' | undefined,
): Record<string, string> {
  if (view !== undefined) params.view = view;
  return params;
}

/**
 * @description Serialize a NAXA subscription scope. Keys are sorted so the same
 * scope always produces the same websocket id.
 */
export function naxaScopeId(scope: Record<string, string>): string {
  const ordered: Record<string, string> = {};
  for (const key of Object.keys(scope).sort()) {
    ordered[key] = scope[key];
  }
  return JSON.stringify(ordered);
}

/**
 * @description True when a NAXA account, BTC, or sync message says the previous
 * HTTP snapshot is stale. The message itself is not the replacement snapshot.
 */
export function naxaResnapshotRequired(message: unknown): boolean {
  if (message === null || typeof message !== 'object') return false;
  const value = message as {
    type?: unknown;
    channel?: unknown;
    contents?: { resnapshotRequired?: unknown };
  };
  if (value.type !== 'subscribed' && value.type !== 'channel_data') return false;
  if (typeof value.channel !== 'string' || !NAXA_CHANNELS.has(value.channel)) return false;
  return value.contents?.resnapshotRequired === true;
}

/**
 * @description True when a spot market channel asks the caller to fetch HTTP
 * again. A snapshot or an ordinary change is not a resnapshot request.
 */
export function naxaSpotMarketResnapshotRequired(message: unknown): boolean {
  if (message === null || typeof message !== 'object') return false;
  const value = message as {
    channel?: unknown;
    contents?: { kind?: unknown; resnapshotRequired?: unknown };
  };
  if (typeof value.channel !== 'string' || !NAXA_SPOT_MARKET_CHANNELS.has(value.channel)) {
    return false;
  }
  return value.contents?.kind === 'resync_required' || value.contents?.resnapshotRequired === true;
}

function requireSpotMarket(scope: { chainId?: string; clobPairId?: string }): void {
  if (!scope.chainId || !scope.clobPairId) {
    throw new Error('spot market scope requires chainId and clobPairId');
  }
}

function spotMarketParams(
  scope: NaxaSpotMarketScope,
  forbidden: string[],
): Record<string, string> {
  requireSpotMarket(scope);
  rejectExtra(scope, forbidden);
  const params: Record<string, string> = {
    chainId: scope.chainId,
    clobPairId: scope.clobPairId,
  };
  if (scope.limit !== undefined) params.limit = scope.limit;
  if (scope.targetHeight !== undefined) params.targetHeight = scope.targetHeight;
  return params;
}

function requireCandleResolution(resolution: string): void {
  if (!NAXA_SPOT_CANDLE_RESOLUTIONS.includes(resolution as NaxaSpotCandleResolution)) {
    throw new Error('spot candle resolution is not one of the seven accepted names');
  }
}

const SPOT_MARKET_FORBIDDEN = ['owner', 'number', 'requestId'];

/** Subscription id for one spot order book. Cursor and candle window are omitted. */
export function naxaSpotOrderbookId(scope: NaxaSpotMarketScope): string {
  return naxaScopeId(spotMarketParams(scope, SPOT_MARKET_FORBIDDEN));
}

/** Subscription id for spot trades. The HTTP cursor is not part of the channel id. */
export function naxaSpotTradesId(scope: NaxaSpotMarketScope): string {
  return naxaScopeId(spotMarketParams(scope, SPOT_MARKET_FORBIDDEN));
}

/** Subscription id for one spot candle resolution. Start and end stay on HTTP. */
export function naxaSpotCandlesId(scope: NaxaSpotCandleScope): string {
  requireCandleResolution(scope.resolution);
  const params = spotMarketParams(scope, SPOT_MARKET_FORBIDDEN);
  params.resolution = scope.resolution;
  return naxaScopeId(params);
}

/**
 * @description REST reads for the accepted NAXA spot and BTC projection.
 */
export default class SpotClient extends RestClient {
  async getAccounts(scope: NaxaAccountScope): Promise<Data> {
    return this.get('/v4/spot/accounts', withPage({
      chainId: scope.chainId,
      owner: scope.owner,
      number: scope.number,
    }, scope));
  }

  async getBalances(scope: NaxaAccountScope): Promise<Data> {
    return this.get('/v4/spot/balances', withPage({
      chainId: scope.chainId,
      owner: scope.owner,
      number: scope.number,
    }, scope));
  }

  async getOrders(scope: NaxaAccountScope): Promise<Data> {
    return this.get('/v4/spot/orders', withPage({
      chainId: scope.chainId,
      owner: scope.owner,
      number: scope.number,
    }, scope));
  }

  async getFillsByAccount(scope: NaxaAccountScope): Promise<Data> {
    rejectExtra(scope, ['clobPairId']);
    return this.get('/v4/spot/fills', withPage({
      chainId: scope.chainId,
      owner: scope.owner,
      number: scope.number,
    }, scope));
  }

  async getFillsByMarket(scope: NaxaPage & NaxaCatalogScope): Promise<Data> {
    rejectExtra(scope, ['owner', 'number']);
    return this.get('/v4/spot/fills', withPage({
      chainId: scope.chainId,
      clobPairId: scope.clobPairId,
    }, scope));
  }

  async getOperationSkips(scope: NaxaAccountScope): Promise<Data> {
    return this.get('/v4/spot/operation-skips', withPage({
      chainId: scope.chainId,
      owner: scope.owner,
      number: scope.number,
    }, scope));
  }

  async getTransfers(scope: NaxaAccountScope): Promise<Data> {
    return this.get('/v4/spot/transfers', withPage({
      chainId: scope.chainId,
      owner: scope.owner,
      number: scope.number,
    }, scope));
  }

  async getBtcAddresses(scope: NaxaBtcOwnerScope): Promise<Data> {
    rejectExtra(scope, ['number', 'requestId', 'genesisHash', 'txid', 'vout', 'view']);
    return this.get('/v4/spot/btc/addresses', withPage({
      chainId: scope.chainId,
      owner: scope.owner,
    }, scope));
  }

  async getBtcDepositsByOwner(scope: NaxaBtcOwnerScope): Promise<Data> {
    rejectExtra(scope, ['number', 'requestId', 'genesisHash', 'txid', 'vout']);
    return this.get('/v4/spot/btc/deposits', withView(withPage({
      chainId: scope.chainId,
      owner: scope.owner,
    }, scope), scope.view));
  }

  async getBtcDepositsByOutpoint(scope: NaxaDepositOutpoint): Promise<Data> {
    rejectExtra(scope, ['owner', 'number', 'requestId']);
    return this.get('/v4/spot/btc/deposits', withView(withPage({
      chainId: scope.chainId,
      genesisHash: scope.genesisHash,
      txid: scope.txid,
      vout: scope.vout,
    }, scope), scope.view));
  }

  async getBtcWithdrawalsByOwner(scope: NaxaBtcOwnerScope): Promise<Data> {
    rejectExtra(scope, ['number', 'requestId', 'genesisHash', 'txid', 'vout']);
    return this.get('/v4/spot/btc/withdrawals', withView(withPage({
      chainId: scope.chainId,
      owner: scope.owner,
    }, scope), scope.view));
  }

  async getBtcWithdrawalsByRequestId(scope: NaxaWithdrawalRequest): Promise<Data> {
    rejectExtra(scope, ['owner', 'number', 'genesisHash', 'txid', 'vout']);
    return this.get('/v4/spot/btc/withdrawals', withView(withPage({
      chainId: scope.chainId,
      requestId: scope.requestId,
    }, scope), scope.view));
  }

  async getCatalog(scope: NaxaCatalogScope): Promise<Data> {
    return this.get('/v4/spot/catalog', {
      chainId: scope.chainId,
      clobPairId: scope.clobPairId,
    });
  }

  async getSync(scope: NaxaSyncScope): Promise<Data> {
    const params: Record<string, string> = { chainId: scope.chainId };
    if (scope.targetHeight !== undefined) params.targetHeight = scope.targetHeight;
    return this.get('/v4/spot/sync', params);
  }

  async getSpotOrderbook(scope: NaxaSpotMarketScope): Promise<Data> {
    return this.get('/v4/spot/orderbook', spotMarketParams(scope, SPOT_MARKET_FORBIDDEN));
  }

  async getSpotTrades(scope: NaxaSpotTradeScope): Promise<Data> {
    const params = spotMarketParams(scope, SPOT_MARKET_FORBIDDEN);
    if (scope.cursor !== undefined) params.cursor = scope.cursor;
    return this.get('/v4/spot/trades', params);
  }

  async getSpotCandles(scope: NaxaSpotCandleScope): Promise<Data> {
    requireCandleResolution(scope.resolution);
    const params = spotMarketParams(scope, SPOT_MARKET_FORBIDDEN);
    params.resolution = scope.resolution;
    if (scope.start !== undefined) params.start = scope.start;
    if (scope.end !== undefined) params.end = scope.end;
    return this.get('/v4/spot/candles', params);
  }
}
