import { EncodeObject } from '@cosmjs/proto-signing';
import { toBech32 } from '@cosmjs/encoding';
import * as Assets from '@dydxprotocol/v4-proto/src/codegen/dydxprotocol/assets/query';
import * as Fees from '@dydxprotocol/v4-proto/src/codegen/dydxprotocol/feetiers/query';
import * as Sub from '@dydxprotocol/v4-proto/src/codegen/dydxprotocol/subaccounts/query';
import * as Bank from 'cosmjs-types/cosmos/bank/v1beta1/query';
import Long from 'long';

import { CompositeClient } from '../../src/clients/composite-client';
import {
  BusinessClient,
  BusinessError,
  businessUint,
} from '../../src/clients/modules/business';
import { SubaccountInfo } from '../../src/clients/subaccount';

const owner = toBech32('dydx', new Uint8Array(20));
const other = toBech32('dydx', Uint8Array.from({ length: 20 }, (_, i) => i + 1));

function queryClient(queryAbci: jest.Mock): BusinessClient {
  return new BusinessClient({ queryAbci } as never, () => Promise.resolve('chain'), 'chain');
}

function accountsBody(overrides: {
  spot?: { found: boolean; id?: { owner: string; number: number } };
  chainId?: string;
  height?: number;
} = {}): Uint8Array {
  return Sub.QueryBusinessAccountsResponse.encode(
    Sub.QueryBusinessAccountsResponse.fromPartial({
      chainId: overrides.chainId ?? 'chain',
      height: Long.fromInt(overrides.height ?? 20),
      spot: overrides.spot ?? { found: false },
    }),
  ).finish();
}

function signFixture(): {
  c: CompositeClient;
  send: jest.Mock;
  query: jest.Mock;
  asset: jest.Mock;
  signer: SubaccountInfo;
} {
  const send = jest.fn((_s: SubaccountInfo, make: () => Promise<EncodeObject[]>) => make());
  const query = jest.fn(() =>
    Promise.resolve({
      height: '20',
      chainId: 'chain',
      data: {
        spot: { found: true, id: { owner, number: '9' } },
      },
    }),
  );
  const asset = jest.fn(() => Promise.resolve({ height: '20', data: { id: '1', denom: 'uasset' } }));
  const c = Object.create(CompositeClient.prototype) as CompositeClient;
  Object.defineProperty(c, 'validatorClient', {
    value: {
      post: { send },
      business: { getBusinessAccounts: query, getAssetConfig: asset },
    },
  });
  return {
    c,
    send,
    query,
    asset,
    signer: {
      address: owner,
      subaccountNumber: 0,
      signingWallet: { address: owner },
    } as SubaccountInfo,
  };
}

describe('A05 amount and identifier boundaries', () => {
  it.each([
    ['0', 64, true],
    ['01', 64, true],
    ['-1', 64, true],
    ['1.5', 64, true],
    ['', 64, true],
    ['18446744073709551616', 64, true],
    ['4294967296', 32, false],
  ] as const)('businessUint rejects %s for uint%s positive=%s', (value, bits, positive) => {
    expect(() => businessUint(value, bits, positive)).toThrow(BusinessError);
  });

  it('accepts legal zero identifiers and preserves unsafe JS integers as strings', () => {
    expect(businessUint('0', 32)).toBe('0');
    expect(businessUint('0', 64)).toBe('0');
    expect(businessUint('9007199254740993', 64, true)).toBe('9007199254740993');
    expect(businessUint('9223372036854775807', 64, true)).toBe('9223372036854775807');
    expect(businessUint('9223372036854775808', 64, true)).toBe('9223372036854775808');
    expect(businessUint('18446744073709551615', 64, true)).toBe('18446744073709551615');
  });

  it.each(['0', '01', '-1', '1.5', '18446744073709551616', '9007199254740993.0'])(
    'rejects invalid deposit quantums %s before broadcast',
    async (quantums) => {
      const { c, send, signer } = signFixture();
      await expect(c.depositAssetToSpot(signer, { assetId: '1', quantums })).rejects.toMatchObject({
        code: 'INVALID_ARGUMENT',
      });
      expect(send).not.toHaveBeenCalled();
    },
  );

  it('encodes 9007199254740993 without JS Number rounding', async () => {
    const { c, signer } = signFixture();
    const amount = '9007199254740993';
    const [msg] = (await c.depositAssetToSpot(signer, {
      assetId: '0',
      quantums: amount,
    })) as unknown as EncodeObject[];
    expect(msg.value.assetId).toBe(0);
    expect(msg.value.quantums.toString()).toBe(amount);
    expect(String(Number(amount))).not.toBe(amount);
  });
});

describe('A02 local create/sign refusals', () => {
  it('rejects invalid owners before any query', async () => {
    const queryAbci = jest.fn();
    const client = queryClient(queryAbci);
    await expect(client.getBusinessAccounts('not-an-address')).rejects.toMatchObject({
      code: 'INVALID_ARGUMENT',
    });
    expect(queryAbci).not.toHaveBeenCalled();
  });

  it('rejects an illegal create type without broadcasting', async () => {
    const { c, send, signer, query } = signFixture();
    await expect(
      c.createBusinessAccount(signer, 'PERPETUAL' as 'SPOT'),
    ).rejects.toMatchObject({ code: 'INVALID_ARGUMENT' });
    expect(send).not.toHaveBeenCalled();
    expect(query).not.toHaveBeenCalled();
  });
});

describe('A06 config and bank distinctions', () => {
  it('does not invent USDC when asset config is missing', async () => {
    const empty = Assets.QueryAssetResponse.encode(
      Assets.QueryAssetResponse.fromPartial({}),
    ).finish();
    const client = queryClient(jest.fn(() => Promise.resolve({ value: empty, height: 20 })));
    await expect(client.getAssetConfig('1')).rejects.toMatchObject({ code: 'CONFIG_UNAVAILABLE' });
  });

  it('rejects asset policy responses that omit the requested asset', async () => {
    const policy = Assets.QueryAssetPolicyResponse.encode(
      Assets.QueryAssetPolicyResponse.fromPartial({}),
    ).finish();
    const client = queryClient(jest.fn(() => Promise.resolve({ value: policy, height: 20 })));
    await expect(client.getAssetPolicy('1')).rejects.toMatchObject({ code: 'CONFIG_UNAVAILABLE' });
  });

  it('keeps bank denomAmount separate from spot quantums semantics', async () => {
    const asset = Assets.QueryAssetResponse.encode(
      Assets.QueryAssetResponse.fromPartial({ asset: { id: 2, denom: 'ubtc' } }),
    ).finish();
    const balance = Bank.QueryBalanceResponse.encode(
      Bank.QueryBalanceResponse.fromPartial({
        balance: { denom: 'ubtc', amount: '9007199254740993' },
      }),
    ).finish();
    const queryAbci = jest
      .fn()
      .mockResolvedValueOnce({ value: asset, height: 20 })
      .mockResolvedValueOnce({ value: balance, height: 20 });
    const result = await queryClient(queryAbci).getBankAssetBalance(owner, '2');
    expect(result.data).toEqual({
      assetId: '2',
      denom: 'ubtc',
      denomAmount: '9007199254740993',
    });
    expect(result.data).not.toHaveProperty('quantums');
  });
});

describe('A08 height and identity mismatches', () => {
  it.each(['0', '-1', '01', 'abc'])('rejects unusable request heights %s', async (height) => {
    const queryAbci = jest.fn();
    await expect(queryClient(queryAbci).getBusinessAccounts(owner, { height })).rejects.toMatchObject(
      { code: expect.stringMatching(/INVALID_ARGUMENT|HEIGHT_UNAVAILABLE/) },
    );
    expect(queryAbci).not.toHaveBeenCalled();
  });

  it('rejects historical heights that are not safe integers even if unsigned', async () => {
    const queryAbci = jest.fn();
    await expect(
      queryClient(queryAbci).getBusinessAccounts(owner, { height: '9007199254740993' }),
    ).rejects.toMatchObject({ code: 'HEIGHT_UNAVAILABLE' });
    expect(queryAbci).not.toHaveBeenCalled();
  });

  it('rejects missing spot lookup fields instead of inventing accounts', async () => {
    const value = Sub.QueryBusinessAccountsResponse.encode(
      Sub.QueryBusinessAccountsResponse.fromPartial({
        chainId: 'chain',
        height: Long.fromInt(20),
      }),
    ).finish();
    await expect(
      queryClient(jest.fn(() => Promise.resolve({ value, height: 20 }))).getBusinessAccounts(owner),
    ).rejects.toMatchObject({ code: 'CONFIG_UNAVAILABLE' });
  });

  it('rejects a found account whose owner does not match the query owner', async () => {
    const value = accountsBody({
      spot: { found: true, id: { owner: other, number: 9 } },
    });
    await expect(
      queryClient(jest.fn(() => Promise.resolve({ value, height: 20 }))).getBusinessAccounts(owner),
    ).rejects.toMatchObject({ code: 'ACCOUNT_TYPE_MISMATCH' });
  });

  it('rejects loaded subaccounts that are not SPOT', async () => {
    const value = Sub.QuerySubaccountResponse.encode(
      Sub.QuerySubaccountResponse.fromPartial({
        subaccount: {
          accountType: 1,
          id: { owner, number: 7 },
        },
      }),
    ).finish();
    await expect(
      queryClient(jest.fn(() => Promise.resolve({ value, height: 20 }))).getBusinessAccount({
        owner,
        number: '7',
      }),
    ).rejects.toMatchObject({ code: 'ACCOUNT_TYPE_MISMATCH' });
  });

  it('rejects reserved former FUNDING account type 3', async () => {
    const value = Sub.QuerySubaccountResponse.encode(
      Sub.QuerySubaccountResponse.fromPartial({
        subaccount: {
          accountType: 3 as never,
          id: { owner, number: 7 },
        },
      }),
    ).finish();
    await expect(
      queryClient(jest.fn(() => Promise.resolve({ value, height: 20 }))).getBusinessAccount({
        owner,
        number: '7',
      }),
    ).rejects.toMatchObject({ code: 'ACCOUNT_TYPE_MISMATCH' });
  });

  it('refuses funds routes when the required business account is missing', async () => {
    const { c, send, signer, query } = signFixture();
    query.mockResolvedValue({
      height: '20',
      chainId: 'chain',
      data: {
        spot: { found: false },
      },
    });
    await expect(
      c.depositAssetToSpot(signer, { assetId: '1', quantums: '1' }),
    ).rejects.toMatchObject({ code: 'ACCOUNT_TYPE_MISMATCH' });
    expect(send).not.toHaveBeenCalled();
  });
});

describe('A01 response shape for discovered identities', () => {
  it('returns non-sequential numbers without fabricating a missing spot id', async () => {
    const value = accountsBody({
      spot: { found: true, id: { owner, number: 128 } },
    });
    const result = await queryClient(
      jest.fn(() => Promise.resolve({ value, height: 20 })),
    ).getBusinessAccounts(owner);
    expect(result.data.spot).toEqual({ found: true, id: { owner, number: '128' } });
    expect(result.data).not.toHaveProperty('funding');
  });
});

describe('getSpotFeeParams', () => {
  it('returns positive tradingFeePpm and rejects missing or zero params', async () => {
    const value = Fees.QuerySpotFeeParamsResponse.encode(
      Fees.QuerySpotFeeParamsResponse.fromPartial({ params: { tradingFeePpm: 1000 } }),
    ).finish();
    const ok = await queryClient(
      jest.fn(() => Promise.resolve({ value, height: 20 })),
    ).getSpotFeeParams();
    expect(ok.data.tradingFeePpm).toBe('1000');
    expect(ok.height).toBe('20');

    const empty = Fees.QuerySpotFeeParamsResponse.encode(
      Fees.QuerySpotFeeParamsResponse.fromPartial({}),
    ).finish();
    await expect(
      queryClient(jest.fn(() => Promise.resolve({ value: empty, height: 20 }))).getSpotFeeParams(),
    ).rejects.toMatchObject({ code: 'CONFIG_UNAVAILABLE' });

    const zero = Fees.QuerySpotFeeParamsResponse.encode(
      Fees.QuerySpotFeeParamsResponse.fromPartial({ params: { tradingFeePpm: 0 } }),
    ).finish();
    await expect(
      queryClient(jest.fn(() => Promise.resolve({ value: zero, height: 20 }))).getSpotFeeParams(),
    ).rejects.toMatchObject({ code: 'CONFIG_UNAVAILABLE' });
  });
});
