import { IndexerConfig } from '../../src/clients/constants';
import { IndexerClient } from '../../src/clients/indexer-client';
import { naxaResnapshotRequired } from '../../src/clients/modules/spot';
import { SocketClient } from '../../src/clients/socket-client';

const mockGet = jest.fn();

jest.mock('axios', () => ({
  create: () => ({ get: mockGet }),
}));

const account = {
  chainId: 'localdydxprotocol',
  owner: 'alice',
  number: '0',
};
const btcOwner = {
  chainId: 'localdydxprotocol',
  owner: 'alice',
};

describe('SpotClient reads', () => {
  const client = new IndexerClient(new IndexerConfig('http://127.0.0.1:3002/', 'ws://127.0.0.1:3003'));

  beforeEach(() => {
    mockGet.mockReset();
    mockGet.mockResolvedValue({ data: { syncing: false, data: [] } });
  });

  async function requestedUrl(run: () => Promise<unknown>): Promise<string> {
    await run();
    expect(mockGet).toHaveBeenCalledTimes(1);
    return mockGet.mock.calls[0][0] as string;
  }

  it('requests each accepted spot path', async () => {
    const cases: Array<[string, () => Promise<unknown>]> = [
      ['/v4/spot/accounts?', () => client.spot.getAccounts(account)],
      ['/v4/spot/balances?', () => client.spot.getBalances(account)],
      ['/v4/spot/orders?', () => client.spot.getOrders(account)],
      ['/v4/spot/fills?', () => client.spot.getFillsByAccount(account)],
      ['/v4/spot/operation-skips?', () => client.spot.getOperationSkips(account)],
      ['/v4/spot/transfers?', () => client.spot.getTransfers(account)],
      ['/v4/spot/btc/addresses?', () => client.spot.getBtcAddresses(btcOwner)],
      ['/v4/spot/btc/deposits?', () => client.spot.getBtcDepositsByOwner(btcOwner)],
      ['/v4/spot/btc/withdrawals?', () => client.spot.getBtcWithdrawalsByOwner(btcOwner)],
      ['/v4/spot/catalog?', () => client.spot.getCatalog({ chainId: account.chainId, clobPairId: '1' })],
      ['/v4/spot/sync?', () => client.spot.getSync({ chainId: account.chainId })],
    ];
    for (const [path, run] of cases) {
      mockGet.mockClear();
      const url = await requestedUrl(run);
      expect(url.startsWith(`http://127.0.0.1:3002${path}`)).toBe(true);
      expect(url).toContain('chainId=localdydxprotocol');
    }
  });

  it('keeps integer query fields as the given strings', async () => {
    const url = await requestedUrl(() => client.spot.getBalances({
      ...account,
      limit: '100',
      targetHeight: '9007199254740993',
    }));
    expect(url).toContain('number=0');
    expect(url).toContain('limit=100');
    expect(url).toContain('targetHeight=9007199254740993');
  });

  it('rejects mixed fill, deposit, and withdrawal scopes before a request', async () => {
    const runs = [
      () => client.spot.getFillsByAccount({ ...account, clobPairId: '1' } as never),
      () => client.spot.getFillsByMarket({ chainId: account.chainId, clobPairId: '1', owner: 'alice' } as never),
      () => client.spot.getBtcDepositsByOwner({ ...account, txid: 'aa' } as never),
      () => client.spot.getBtcDepositsByOutpoint({
        chainId: account.chainId,
        genesisHash: 'ab',
        txid: 'cd',
        vout: '0',
        owner: 'alice',
      } as never),
      () => client.spot.getBtcWithdrawalsByOwner({ ...account, requestId: 'ee' } as never),
      () => client.spot.getBtcWithdrawalsByRequestId({
        chainId: account.chainId,
        requestId: 'ee',
        owner: 'alice',
      } as never),
    ];
    for (const run of runs) {
      mockGet.mockClear();
      await expect(run()).rejects.toThrow(/spot scope cannot include/);
      expect(mockGet).not.toHaveBeenCalled();
    }
  });

  it('propagates a snapshot change without reusing the cursor', async () => {
    const error = Object.assign(new Error('Request failed'), {
      response: { status: 409, data: { error: 'SNAPSHOT_CHANGED' } },
    });
    mockGet.mockRejectedValueOnce(error);
    await expect(client.spot.getOrders({ ...account, cursor: 'old-cursor' })).rejects.toBe(error);
    expect(mockGet).toHaveBeenCalledTimes(1);
    expect(mockGet.mock.calls[0][0]).toContain('cursor=old-cursor');
  });
});

describe('NAXA invalidation subscriptions', () => {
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

  it('subscribes and unsubscribes with a sorted scope id', () => {
    const sent: string[] = [];
    const client = clientWithSent(sent);
    const spot = { owner: 'alice', number: '0', chainId: 'localdydxprotocol' };
    client.subscribeToNaxaSpotAccount(spot);
    client.unsubscribeFromNaxaSpotAccount(spot);
    client.subscribeToNaxaBtcAccount({ owner: 'alice', chainId: 'localdydxprotocol' });
    client.unsubscribeFromNaxaBtcAccount({ chainId: 'localdydxprotocol', owner: 'alice' });
    client.subscribeToNaxaProjectionSync({ chainId: 'localdydxprotocol' });
    client.unsubscribeFromNaxaProjectionSync({ chainId: 'localdydxprotocol' });

    expect(JSON.parse(sent[0])).toEqual({
      type: 'subscribe',
      channel: 'naxa_spot_account',
      id: '{"chainId":"localdydxprotocol","number":"0","owner":"alice"}',
    });
    expect(JSON.parse(sent[1])).toEqual({
      type: 'unsubscribe',
      channel: 'naxa_spot_account',
      id: '{"chainId":"localdydxprotocol","number":"0","owner":"alice"}',
    });
    expect(JSON.parse(sent[2]).channel).toBe('naxa_btc_account');
    expect(JSON.parse(sent[3]).type).toBe('unsubscribe');
    expect(JSON.parse(sent[4])).toEqual({
      type: 'subscribe',
      channel: 'naxa_projection_sync',
      id: '{"chainId":"localdydxprotocol"}',
    });
    expect(JSON.parse(sent[5]).type).toBe('unsubscribe');
  });

  it('recognizes only NAXA resnapshot messages', () => {
    const contents = { resnapshotRequired: true, invalidated: true };
    expect(naxaResnapshotRequired({
      type: 'subscribed',
      channel: 'naxa_spot_account',
      contents,
    })).toBe(true);
    expect(naxaResnapshotRequired({
      type: 'channel_data',
      channel: 'naxa_btc_account',
      contents,
    })).toBe(true);
    expect(naxaResnapshotRequired({
      type: 'channel_data',
      channel: 'naxa_projection_sync',
      contents,
    })).toBe(true);
    expect(naxaResnapshotRequired({
      type: 'channel_data',
      channel: 'v4_trades',
      contents,
    })).toBe(false);
    expect(naxaResnapshotRequired({
      type: 'channel_data',
      channel: 'naxa_spot_account',
      contents: { resnapshotRequired: false },
    })).toBe(false);
  });
});
