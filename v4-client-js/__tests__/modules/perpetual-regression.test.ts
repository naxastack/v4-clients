import { Method } from '@cosmjs/tendermint-rpc';
import Long from 'long';

import { IndexerConfig } from '../../src/clients/constants';
import { IndexerClient } from '../../src/clients/indexer-client';
import { Post } from '../../src/clients/modules/post';
import { Order_Side, Order_TimeInForce } from '../../src/clients/modules/proto-includes';
import { SocketClient, CandlesResolution } from '../../src/clients/socket-client';
import { SubaccountInfo } from '../../src/clients/subaccount';
import { DenomConfig, OrderFlags } from '../../src/clients/types';
import {
  TYPE_URL_MSG_CANCEL_ORDER,
  TYPE_URL_MSG_PLACE_ORDER,
} from '../../src/clients/constants';
import { Get } from '../../src/clients/modules/get';
import { EncodeObject } from '@cosmjs/proto-signing';
import { MsgCancelOrder, MsgPlaceOrder } from '@dydxprotocol/v4-proto/src/codegen/dydxprotocol/clob/tx';

const mockGet = jest.fn();

jest.mock('axios', () => ({
  create: () => ({ get: mockGet }),
}));

const MARKET = 'BTC-USD';

describe('perpetual market reads stay on the v4 paths', () => {
  const client = new IndexerClient(new IndexerConfig('http://127.0.0.1:3002/', 'ws://127.0.0.1:3003'));

  beforeEach(() => {
    mockGet.mockReset();
    mockGet.mockResolvedValue({ data: { bids: [], asks: [] } });
  });

  async function url(run: () => Promise<unknown>): Promise<string> {
    await run();
    expect(mockGet).toHaveBeenCalledTimes(1);
    return mockGet.mock.calls[0][0] as string;
  }

  it('reads the order book, trades, and candles by market name', async () => {
    const book = await url(() => client.markets.getPerpetualMarketOrderbook(MARKET));
    expect(book).toBe('http://127.0.0.1:3002/v4/orderbooks/perpetualMarket/BTC-USD');

    mockGet.mockClear();
    const trades = await url(() => client.markets.getPerpetualMarketTrades(MARKET));
    expect(trades).toBe('http://127.0.0.1:3002/v4/trades/perpetualMarket/BTC-USD');

    mockGet.mockClear();
    const candles = await url(() => client.markets.getPerpetualMarketCandles(MARKET, '1MIN'));
    expect(candles).toBe('http://127.0.0.1:3002/v4/candles/perpetualMarkets/BTC-USD?resolution=1MIN');
  });
});

describe('perpetual market subscriptions stay on the v4 channels', () => {
  it('subscribes and unsubscribes with the market id', () => {
    const sent: string[] = [];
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

    client.subscribeToOrderbook(MARKET);
    client.unsubscribeFromOrderbook(MARKET);
    client.subscribeToTrades(MARKET);
    client.unsubscribeFromTrades(MARKET);
    client.subscribeToCandles(MARKET, CandlesResolution.ONE_MINUTE);
    client.unsubscribeFromCandles(MARKET, CandlesResolution.ONE_MINUTE);

    expect(sent.map((raw) => JSON.parse(raw))).toEqual([
      { type: 'subscribe', channel: 'v4_orderbook', id: 'BTC-USD', batched: true },
      { type: 'unsubscribe', channel: 'v4_orderbook', id: 'BTC-USD' },
      { type: 'subscribe', channel: 'v4_trades', id: 'BTC-USD', batched: true },
      { type: 'unsubscribe', channel: 'v4_trades', id: 'BTC-USD' },
      { type: 'subscribe', channel: 'v4_candles', id: 'BTC-USD/1MIN', batched: true },
      { type: 'unsubscribe', channel: 'v4_candles', id: 'BTC-USD/1MIN' },
    ]);
  });
});

describe('perpetual place and cancel stay on the order messages', () => {
  it('sends a short-term place and cancel without the spot broadcast path', async () => {
    const post = new Post({} as Get, 'localdydxprotocol', {
      USDC_DENOM: 'uusdc',
      USDC_DECIMALS: 6,
      CHAINTOKEN_DENOM: 'adv4tnt',
      CHAINTOKEN_DECIMALS: 18,
    } as DenomConfig);
    const seen: Array<{ zeroFee: boolean; mode: string; typeUrl: string }> = [];
    jest.spyOn(post, 'account').mockResolvedValue({
      address: 'dydx1alice',
      pubkey: null,
      accountNumber: 1,
      sequence: 1,
    });
    jest.spyOn(post, 'send').mockImplementation(async (_subaccount, messaging, zeroFee, _gasPrice, _memo, broadcastMode) => {
      const msgs = await messaging();
      const mode = broadcastMode ?? (post as unknown as {
        defaultBroadcastMode: (messages: EncodeObject[]) => string;
      }).defaultBroadcastMode(msgs);
      seen.push({ zeroFee, mode: String(mode), typeUrl: msgs[0].typeUrl });
      const place = msgs[0].value as MsgPlaceOrder;
      const cancel = msgs[0].value as MsgCancelOrder;
      if (msgs[0].typeUrl === TYPE_URL_MSG_PLACE_ORDER) {
        expect(place.order?.orderId?.clobPairId).toBe(1);
        expect(place.order?.orderId?.clientId).toBe(11);
        expect(place.order?.orderId?.orderFlags).toBe(OrderFlags.SHORT_TERM);
        expect(place.order?.quantums.toString()).toBe('10');
        expect(place.order?.subticks.toString()).toBe('2');
        expect(place.order?.maxTradingFeePpm).toBe(0);
        expect(place.order?.orderEpoch.toString()).toBe('0');
      } else {
        expect(cancel.orderId?.clobPairId).toBe(1);
        expect(cancel.orderId?.clientId).toBe(11);
        expect(cancel.orderId?.orderFlags).toBe(OrderFlags.SHORT_TERM);
      }
      return {} as never;
    });

    const wallet = { address: 'dydx1alice', subaccountNumber: 0 } as SubaccountInfo;
    await post.placeOrder(
      wallet,
      11,
      1,
      Order_Side.SIDE_BUY,
      Long.fromInt(10),
      Long.fromInt(2),
      Order_TimeInForce.TIME_IN_FORCE_UNSPECIFIED,
      OrderFlags.SHORT_TERM,
      false,
      30,
    );
    await post.cancelOrder(wallet, 11, OrderFlags.SHORT_TERM, 1, 30);

    expect(seen).toEqual([
      { zeroFee: true, mode: String(Method.BroadcastTxSync), typeUrl: TYPE_URL_MSG_PLACE_ORDER },
      { zeroFee: true, mode: String(Method.BroadcastTxSync), typeUrl: TYPE_URL_MSG_CANCEL_ORDER },
    ]);
  });
});
