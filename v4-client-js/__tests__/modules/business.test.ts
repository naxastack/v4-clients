import * as Btc from '@dydxprotocol/v4-proto/src/codegen/dydxprotocol/btcbridge/btcbridge';
import * as Assets from '@dydxprotocol/v4-proto/src/codegen/dydxprotocol/assets/query';
import * as Clob from '@dydxprotocol/v4-proto/src/codegen/dydxprotocol/clob/query';
import * as Bank from 'cosmjs-types/cosmos/bank/v1beta1/query';
import {
  BusinessClient,
  BusinessError,
  businessQueryTransport,
} from '../../src/clients/modules/business';
import * as Sub from '@dydxprotocol/v4-proto/src/codegen/dydxprotocol/subaccounts/query';
import { toBech32 } from '@cosmjs/encoding';
import Long from 'long';

const owner = toBech32('dydx', new Uint8Array(20));
describe('business account query contract', () => {
  it('reads explicit identity and rejects incorrect context', async () => {
    const bytes = Sub.QueryBusinessAccountsResponse.encode(
      Sub.QueryBusinessAccountsResponse.fromPartial({
        chainId: 'chain',
        height: Long.fromInt(20),
        spot: { found: true, id: { owner, number: 7 } },
      }),
    ).finish();
    const query = jest.fn(() => Promise.resolve({ value: bytes, height: 20 }));
    const client = new BusinessClient(
      { queryAbci: query } as any,
      () => Promise.resolve('chain'),
      'chain',
    );
    const result = await client.getBusinessAccounts(owner);
    expect(result.data.spot.id?.number).toBe('7');
    expect(result.data).not.toHaveProperty('funding');
    expect(result.height).toBe('20');
    await expect(client.getBusinessAccounts(owner, { height: '19' })).rejects.toMatchObject({
      code: 'HEIGHT_UNAVAILABLE',
    });
  });
  it.each([0, 1, 2])('requires an explicit default PERP account (type %s)', async (accountType) => {
    const value = Sub.QuerySubaccountResponse.encode(
      Sub.QuerySubaccountResponse.fromPartial({
        subaccount: { accountType, id: { owner, number: 0 } },
      }),
    ).finish();
    const client = new BusinessClient(
      { queryAbci: jest.fn(() => Promise.resolve({ value, height: 20 })) } as never,
      () => Promise.resolve('chain'),
      'chain',
    );
    const result = client.getDefaultPerpetualAccount(owner);
    if (accountType === 1) {
      await expect(result).resolves.toMatchObject({ data: { id: { owner, number: '0' } } });
    } else {
      await expect(result).rejects.toMatchObject({ code: 'ACCOUNT_TYPE_MISMATCH' });
    }
  });
  it('honors cancellation before issuing a query', async () => {
    const query = jest.fn();
    const client = new BusinessClient(
      { queryAbci: query } as any,
      () => Promise.resolve('chain'),
      'chain',
    );
    const controller = new AbortController();
    controller.abort();
    await expect(
      client.getBusinessAccounts(owner, { signal: controller.signal }),
    ).rejects.toBeInstanceOf(BusinessError);
    expect(query).not.toHaveBeenCalled();
  });
  it('decodes account amounts using the existing Go Gob integer adapter, not raw bytes', async () => {
    const value = Sub.QuerySubaccountResponse.encode(
      Sub.QuerySubaccountResponse.fromPartial({
        subaccount: {
          accountType: 2,
          id: { owner, number: 7 },
          assetPositions: [
            {
              assetId: 1,
              quantums: Uint8Array.from([2, 3, 232]),
              statefulReservedQuantums: Uint8Array.from([2]),
            },
          ],
        },
      }),
    ).finish();
    const client = new BusinessClient(
      { queryAbci: jest.fn(() => Promise.resolve({ value, height: 20 })) } as never,
      () => Promise.resolve('chain'),
      'chain',
    );
    const result = await client.getBusinessAccount({ owner, number: '7' });
    expect(result.data?.assetPositions[0].quantums).toBe('1000');
    expect(result.data?.assetPositions[0].statefulReservedQuantums).toBe('0');
  });
  it.each([0, NaN, 21])('rejects unverifiable metadata height %s', async (height) => {
    const value = Sub.QueryBusinessAccountsResponse.encode(
      Sub.QueryBusinessAccountsResponse.fromPartial({
        chainId: 'chain',
        height: Long.fromInt(20),
        spot: { found: false },
      }),
    ).finish();
    const client = new BusinessClient(
      { queryAbci: jest.fn(() => Promise.resolve({ value, height })) } as never,
      () => Promise.resolve('chain'),
      'chain',
    );
    await expect(client.getBusinessAccounts(owner, { height: '20' })).rejects.toMatchObject({
      code: 'HEIGHT_UNAVAILABLE',
    });
  });
  it('rejects a different node chain before querying', async () => {
    const queryAbci = jest.fn();
    const client = new BusinessClient(
      { queryAbci } as never,
      () => Promise.resolve('other'),
      'chain',
    );
    await expect(client.getBusinessAccounts(owner)).rejects.toMatchObject({ code: 'WRONG_CHAIN' });
    expect(queryAbci).not.toHaveBeenCalled();
  });
  it('coalesces timed out pending reads and permits caller cancellation without repeated queries', async () => {
    jest.useFakeTimers({ doNotFake: ['performance'] });
    try {
      let resolve!: (x: { value: Uint8Array; height: number }) => void;
      const pending = new Promise<{ value: Uint8Array; height: number }>((r) => {
        resolve = r;
      });
      const queryAbci = jest.fn(() => pending);
      const client = new BusinessClient(
        { queryAbci } as never,
        () => Promise.resolve('chain'),
        'chain',
      );
      const first = client.getBusinessAccounts(owner);
      const assertion = expect(first).rejects.toMatchObject({ code: 'TIMEOUT' });
      await Promise.resolve();
      jest.advanceTimersByTime(10000);
      await assertion;
      const controller = new AbortController();
      const next = client.getBusinessAccounts(owner, { signal: controller.signal });
      const cancelled = expect(next).rejects.toMatchObject({ code: 'ABORTED' });
      await Promise.resolve();
      controller.abort();
      await cancelled;
      expect(queryAbci).toHaveBeenCalledTimes(1);
      resolve({
        value: Sub.QueryBusinessAccountsResponse.encode(
          Sub.QueryBusinessAccountsResponse.fromPartial({
            chainId: 'chain',
            height: Long.fromInt(20),
            spot: { found: false },
          }),
        ).finish(),
        height: 20,
      });
      await pending;
    } finally {
      jest.useRealTimers();
    }
  });
  it.each(['0', '101', '-1', '01'])('rejects an invalid page limit %s', async (limit) => {
    const client = new BusinessClient(
      { queryAbci: jest.fn() } as never,
      () => Promise.resolve('chain'),
      'chain',
    );
    await expect(client.listSpotMarkets({ limit })).rejects.toMatchObject({
      code: 'INVALID_ARGUMENT',
    });
  });
  it.each(['!', 'A', 'A==='])('rejects malformed page cursors %s without querying', async (key) => {
    const queryAbci = jest.fn();
    const client = new BusinessClient(
      { queryAbci } as never,
      () => Promise.resolve('chain'),
      'chain',
    );
    await expect(client.listSpotMarkets({ key })).rejects.toMatchObject({
      code: 'INVALID_ARGUMENT',
    });
    expect(queryAbci).not.toHaveBeenCalled();
  });
  it('rejects a body from another chain even if metadata height is valid', async () => {
    const value = Sub.QueryBusinessAccountsResponse.encode(
      Sub.QueryBusinessAccountsResponse.fromPartial({
        chainId: 'other',
        height: Long.fromInt(20),
        spot: { found: false },
      }),
    ).finish();
    const client = new BusinessClient(
      { queryAbci: jest.fn(() => Promise.resolve({ value, height: 20 })) } as never,
      () => Promise.resolve('chain'),
      'chain',
    );
    await expect(client.getBusinessAccounts(owner)).rejects.toMatchObject({ code: 'WRONG_CHAIN' });
  });
  it('preserves structured chain errors in the same ABCI connection', async () => {
    const abciQuery = jest.fn(() =>
      Promise.resolve({
        code: 6,
        codespace: 'subaccounts',
        log: 'invalid account',
        height: 20,
        value: new Uint8Array(),
      }),
    );
    const transport = businessQueryTransport({ abciQuery } as never);
    await expect(transport.queryAbci('/route', new Uint8Array([1]), 20)).rejects.toMatchObject({
      code: 6,
      codespace: 'subaccounts',
      rawLog: 'invalid account',
    });
    expect(abciQuery).toHaveBeenCalledWith({
      path: '/route',
      data: new Uint8Array([1]),
      height: 20,
      prove: false,
    });
  });
  it('retains nextKey on a filtered empty market page and never auto-fetches', async () => {
    const value = Clob.QueryClobPairAllResponse.encode(
      Clob.QueryClobPairAllResponse.fromPartial({
        clobPair: [{ id: 0, perpetualClobMetadata: { perpetualId: 0 } }],
        pagination: { nextKey: Uint8Array.from([1]) },
      }),
    ).finish();
    const queryAbci = jest.fn(() => Promise.resolve({ value, height: 20 }));
    const client = new BusinessClient(
      { queryAbci } as never,
      () => Promise.resolve('chain'),
      'chain',
    );
    const result = await client.listSpotMarkets({ limit: '1' });
    expect(result.data.markets).toEqual([]);
    expect(result.data.nextKey).toBe('AQ==');
    expect(queryAbci).toHaveBeenCalledTimes(1);
  });
  it('pins the policy-state query to the first real response height', async () => {
    const value = Assets.QueryAssetPolicyResponse.encode(
      Assets.QueryAssetPolicyResponse.fromPartial({ policy: { assetId: 1, status: 1 } }),
    ).finish();
    const state = Assets.QueryAssetPolicyStateResponse.encode(
      Assets.QueryAssetPolicyStateResponse.fromPartial({
        state: { assetId: 1, policyVersion: Long.fromInt(1) },
      }),
    ).finish();
    const queryAbci = jest
      .fn()
      .mockResolvedValueOnce({ value, height: 20 })
      .mockResolvedValueOnce({ value: state, height: 21 });
    const client = new BusinessClient(
      { queryAbci } as never,
      () => Promise.resolve('chain'),
      'chain',
    );
    await expect(client.getAssetPolicy('1')).rejects.toMatchObject({ code: 'HEIGHT_UNAVAILABLE' });
    expect(queryAbci.mock.calls[1][2]).toBe(20);
  });
  it('does not fabricate bank zero from a missing coin response', async () => {
    const asset = Assets.QueryAssetResponse.encode(
      Assets.QueryAssetResponse.fromPartial({ asset: { id: 0, denom: 'uusdc' } }),
    ).finish();
    const empty = Bank.QueryBalanceResponse.encode(
      Bank.QueryBalanceResponse.fromPartial({}),
    ).finish();
    const queryAbci = jest
      .fn()
      .mockResolvedValueOnce({ value: asset, height: 20 })
      .mockResolvedValueOnce({ value: empty, height: 20 });
    const client = new BusinessClient(
      { queryAbci } as never,
      () => Promise.resolve('chain'),
      'chain',
    );
    await expect(client.getBankAssetBalance(owner, '0')).rejects.toMatchObject({
      code: 'CONFIG_UNAVAILABLE',
    });
  });
});

describe('BTC node read prerequisites', () => {
  it.each([
    ['getBtcUserOperationReadiness', 'UserOperationReadiness', Btc.QueryUserOperationReadinessResponse],
    ['getBtcStatus', 'Status', Btc.QueryStatusResponse],
    ['getBtcAddressPolicy', 'TSSAddressPolicy', Btc.QueryTSSAddressPolicyResponse],
    ['getBtcTssState', 'TSSState', Btc.QueryTSSStateResponse],
    ['getBtcWithdrawalParams', 'WithdrawalParams', Btc.QueryWithdrawalParamsResponse],
    ['getBtcReserveSummary', 'ReserveSummary', Btc.QueryReserveSummaryResponse],
  ] as const)('reads %s through the bounded height-aware transport', async (method, rpc, codec) => {
    const value = codec.encode(codec.fromPartial({}) as never).finish();
    const queryAbci = jest.fn(() => Promise.resolve({ value, height: 20 }));
    const client = new BusinessClient({ queryAbci } as never, () => Promise.resolve('chain'), 'chain');
    const result = await client[method]({ height: '20' });
    expect(result.height).toBe('20');
    expect(queryAbci).toHaveBeenCalledWith(`/dydxprotocol.btcbridge.Query/${rpc}`, expect.any(Uint8Array), 20);
  });
});
