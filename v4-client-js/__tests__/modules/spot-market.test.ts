import { IndexerConfig } from '../../src/clients/constants';
import { IndexerClient } from '../../src/clients/indexer-client';
import {
  naxaResnapshotRequired,
  naxaSpotMarketResnapshotRequired,
} from '../../src/clients/modules/spot';
import { SocketClient } from '../../src/clients/socket-client';

const mockGet = jest.fn();

jest.mock('axios', () => ({
  create: () => ({ get: mockGet }),
}));

const market = {
  chainId: 'localdydxprotocol',
  clobPairId: '7',
};

describe('Spot market reads', () => {
  const client = new IndexerClient(new IndexerConfig('http://127.0.0.1:3002/', 'ws://127.0.0.1:3003'));

  beforeEach(() => {
    mockGet.mockReset();
    mockGet.mockResolvedValue({ data: { status: 'ready' } });
  });

  async function requestedUrl(run: () => Promise<unknown>): Promise<string> {
    await run();
    expect(mockGet).toHaveBeenCalledTimes(1);
    return mockGet.mock.calls[0][0] as string;
  }

  it('requests the three spot market paths', async () => {
    const cases: Array<[string, () => Promise<unknown>]> = [
      ['/v4/spot/orderbook?', () => client.spot.getSpotOrderbook(market)],
      ['/v4/spot/trades?', () => client.spot.getSpotTrades(market)],
      ['/v4/spot/candles?', () => client.spot.getSpotCandles({ ...market, resolution: '1HOUR' })],
    ];
    for (const [path, run] of cases) {
      mockGet.mockClear();
      const url = await requestedUrl(run);
      expect(url.startsWith(`http://127.0.0.1:3002${path}`)).toBe(true);
      expect(url).toContain('chainId=localdydxprotocol');
      expect(url).toContain('clobPairId=7');
    }
  });

  it('keeps market query fields as the given strings', async () => {
    const book = await requestedUrl(() => client.spot.getSpotOrderbook({
      ...market,
      limit: '100',
      targetHeight: '9007199254740993',
    }));
    expect(book).toContain('limit=100');
    expect(book).toContain('targetHeight=9007199254740993');

    mockGet.mockClear();
    const trades = await requestedUrl(() => client.spot.getSpotTrades({
      ...market,
      cursor: 'ab',
    }));
    expect(trades).toContain('cursor=ab');

    mockGet.mockClear();
    const candles = await requestedUrl(() => client.spot.getSpotCandles({
      ...market,
      resolution: '5MINS',
      start: '2026-11-19T00:00:00.000Z',
      end: '2026-11-19T01:00:00.000Z',
    }));
    expect(candles).toContain('resolution=5MINS');
    expect(candles).toContain('start=2026-11-19T00:00:00.000Z');
    expect(candles).toContain('end=2026-11-19T01:00:00.000Z');
  });

  it('rejects a missing pair, a bad resolution, and an account field before a request', async () => {
    const runs = [
      () => client.spot.getSpotOrderbook({ chainId: '', clobPairId: '7' }),
      () => client.spot.getSpotCandles({ ...market, resolution: '5MIN' as '1MIN' }),
      () => client.spot.getSpotTrades({ ...market, owner: 'alice' } as never),
    ];
    for (const run of runs) {
      mockGet.mockClear();
      await expect(run()).rejects.toThrow(/spot market scope requires|resolution is not one of|spot scope cannot include/);
      expect(mockGet).not.toHaveBeenCalled();
    }
  });

  it('propagates an indexer error without substituting an empty book', async () => {
    const error = Object.assign(new Error('Request failed'), {
      response: { status: 503, data: { error: 'BOOK_SYNCING', status: 'syncing' } },
    });
    mockGet.mockRejectedValueOnce(error);
    await expect(client.spot.getSpotOrderbook(market)).rejects.toBe(error);
    expect(mockGet).toHaveBeenCalledTimes(1);
  });
});

describe('NAXA spot market subscriptions', () => {
  function clientWithSent(sent: string[]): SocketClient {
    const client = new SocketClient(
      new IndexerConfig('http://127.0.0.1:3002', 'ws://127.0.0.1:3003'),
      () => undefined,
      () => undefined,
      () => undefined,
      () => undefined,
    );
    (client as unknown as { ws: { send: (data: string) => void } }).ws = {
      send: (data: string) => { sent.push(data); },
    };
    return client;
  }

  it('subscribes with a sorted id and keeps the perpetual order book channel', () => {
    const sent: string[] = [];
    const client = clientWithSent(sent);
    const scope = { clobPairId: '7', chainId: 'localdydxprotocol', limit: '100' };
    client.subscribeToNaxaSpotOrderbook(scope);
    client.unsubscribeFromNaxaSpotOrderbook(scope);
    client.subscribeToNaxaSpotTrades(scope);
    client.unsubscribeFromNaxaSpotTrades(scope);
    client.subscribeToNaxaSpotCandles({ ...scope, resolution: '1DAY' });
    client.unsubscribeFromNaxaSpotCandles({ resolution: '1DAY', chainId: 'localdydxprotocol', clobPairId: '7' });
    client.subscribeToOrderbook('BTC-USD');

    const id = '{"chainId":"localdydxprotocol","clobPairId":"7","limit":"100"}';
    expect(JSON.parse(sent[0])).toEqual({ type: 'subscribe', channel: 'naxa_spot_orderbook', id });
    expect(JSON.parse(sent[1])).toEqual({ type: 'unsubscribe', channel: 'naxa_spot_orderbook', id });
    expect(JSON.parse(sent[2])).toEqual({ type: 'subscribe', channel: 'naxa_spot_trades', id });
    expect(JSON.parse(sent[3]).type).toBe('unsubscribe');
    expect(JSON.parse(sent[4])).toEqual({
      type: 'subscribe',
      channel: 'naxa_spot_candles',
      id: '{"chainId":"localdydxprotocol","clobPairId":"7","limit":"100","resolution":"1DAY"}',
    });
    expect(JSON.parse(sent[4]).id).not.toContain('cursor');
    expect(JSON.parse(sent[5])).toEqual({
      type: 'unsubscribe',
      channel: 'naxa_spot_candles',
      id: '{"chainId":"localdydxprotocol","clobPairId":"7","resolution":"1DAY"}',
    });
    expect(JSON.parse(sent[6])).toEqual({
      type: 'subscribe',
      channel: 'v4_orderbook',
      id: 'BTC-USD',
      batched: true,
    });
  });

  it('does not subscribe when the candle resolution is rejected', () => {
    const sent: string[] = [];
    const client = clientWithSent(sent);
    expect(() => client.subscribeToNaxaSpotCandles({
      ...market,
      resolution: '1MINS' as '1MIN',
    })).toThrow(/resolution is not one of/);
    expect(sent).toEqual([]);
  });

  it('recognizes a market resnapshot without treating a snapshot as one', () => {
    expect(naxaSpotMarketResnapshotRequired({
      type: 'channel_data',
      channel: 'naxa_spot_trades',
      contents: { kind: 'resync_required', resnapshotRequired: true },
    })).toBe(true);
    expect(naxaSpotMarketResnapshotRequired({
      type: 'channel_data',
      channel: 'naxa_spot_orderbook',
      contents: { kind: 'change', resnapshotRequired: true, replace: true },
    })).toBe(true);
    expect(naxaSpotMarketResnapshotRequired({
      type: 'subscribed',
      channel: 'naxa_spot_candles',
      contents: { kind: 'snapshot', status: 'ready' },
    })).toBe(false);
    expect(naxaSpotMarketResnapshotRequired({
      type: 'channel_data',
      channel: 'naxa_spot_account',
      contents: { resnapshotRequired: true },
    })).toBe(false);
    expect(naxaSpotMarketResnapshotRequired({
      type: 'channel_data',
      channel: 'v4_trades',
      contents: { kind: 'resync_required', resnapshotRequired: true },
    })).toBe(false);
    expect(naxaResnapshotRequired({
      type: 'channel_data',
      channel: 'naxa_spot_orderbook',
      contents: { resnapshotRequired: true },
    })).toBe(false);
  });
});
