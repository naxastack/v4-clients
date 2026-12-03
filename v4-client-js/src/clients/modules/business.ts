import { fromBech32 } from '@cosmjs/encoding';
import { QueryClient } from '@cosmjs/stargate';
import type { Tendermint37Client } from '@cosmjs/tendermint-rpc';
import * as Assets from '@dydxprotocol/v4-proto/src/codegen/dydxprotocol/assets/query';
import * as Btc from '@dydxprotocol/v4-proto/src/codegen/dydxprotocol/btcbridge/btcbridge';
import * as Clob from '@dydxprotocol/v4-proto/src/codegen/dydxprotocol/clob/query';
import * as Fees from '@dydxprotocol/v4-proto/src/codegen/dydxprotocol/feetiers/query';
import * as Sub from '@dydxprotocol/v4-proto/src/codegen/dydxprotocol/subaccounts/query';
import * as Bank from 'cosmjs-types/cosmos/bank/v1beta1/query';
import Long from 'long';

import { parseToPrimitives } from '../helpers/request-helpers';

export type AccountId = { owner: string; number: string };
export type QueryAt = { height?: string; signal?: AbortSignal };
export type NodeResult<T> = { chainId: string; height: string; data: T };
export class BusinessError extends Error {
  constructor(
    public readonly code: string,
    message = code,
  ) {
    super(message);
    this.name = 'BusinessError';
  }
}
export class BusinessChainError extends Error {
  constructor(
    public readonly code: number,
    public readonly codespace: string,
    public readonly rawLog: string,
  ) {
    super(`Query failed (${codespace}:${code}): ${rawLog}`);
    this.name = 'BusinessChainError';
  }
}
export function businessQueryTransport(
  client: Pick<Tendermint37Client, 'abciQuery'>,
): Pick<QueryClient, 'queryAbci'> {
  return {
    queryAbci: async (path, data, height): ReturnType<QueryClient['queryAbci']> => {
      const result = await client.abciQuery({ path, data, height, prove: false });
      const code = result.code ?? 0;
      if (code !== 0) throw new BusinessChainError(code, result.codespace ?? '', result.log ?? '');
      if (result.height === undefined) throw new BusinessError('HEIGHT_UNAVAILABLE');
      return { value: result.value, height: result.height };
    },
  };
}
export function businessUint(value: string, bits: 32 | 64, positive = false): string {
  if (
    typeof value !== 'string' ||
    !/^(0|[1-9][0-9]*)$/.test(value) ||
    value.length > 20 ||
    BigInt(value) >= BigInt(2) ** BigInt(bits) ||
    (positive && value === '0')
  )
    throw new BusinessError('INVALID_ARGUMENT');
  return value;
}
function address(owner: string): void {
  try {
    fromBech32(owner);
  } catch {
    throw new BusinessError('INVALID_ARGUMENT', 'Invalid account address');
  }
}
export type Normalized<T> = T extends Long | bigint
  ? string
  : T extends Uint8Array
    ? Uint8Array
    : T extends number
      ? string
      : T extends Array<infer U>
        ? Normalized<U>[]
        : T extends object
          ? {
              [K in keyof T]: K extends
                | 'atomicResolution'
                | 'denomExponent'
                | 'quantumConversionExponent'
                ? T[K]
                : Normalized<T[K]>;
            }
          : T;
function normalized(value: unknown, key = ''): unknown {
  if (Long.isLong(value) || typeof value === 'bigint') return value.toString();
  if (value instanceof Uint8Array) {
    if (key === 'quantums' || key === 'statefulReservedQuantums') {
      if (value.length === 0 || (value[0] !== 2 && value[0] !== 3))
        throw new BusinessError('CONFIG_UNAVAILABLE', 'Invalid serialized account amount');
      return String(parseToPrimitives(value));
    }
    return value;
  }
  if (Array.isArray(value)) return value.map((x) => normalized(x));
  if (value !== null && typeof value === 'object')
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, normalized(v, k)]));
  if (typeof value === 'number' && !/Exponent$|Resolution$/.test(key)) {
    if (!Number.isSafeInteger(value)) throw new BusinessError('INVALID_ARGUMENT');
    return String(value);
  }
  return value;
}
type Codec<R = unknown> = {
  encode: (x: never) => { finish: () => Uint8Array };
  decode: (x: Uint8Array) => R;
  fromPartial: (x: never) => unknown;
};
export class BusinessClient {
  private inFlight = new Map<string, Promise<NodeResult<unknown>>>();
  constructor(
    private query: Pick<QueryClient, 'queryAbci'>,
    private chain: () => Promise<string>,
    private expectedChain: string,
  ) {}

  private async raw<R>(
    service: string,
    method: string,
    request: Codec,
    response: Codec<R>,
    input: unknown,
    at: QueryAt = {},
  ): Promise<NodeResult<Normalized<R>>> {
    if (at.signal?.aborted === true) throw new BusinessError('ABORTED');
    const height = at.height === undefined ? undefined : Number(businessUint(at.height, 64, true));
    if (height !== undefined && !Number.isSafeInteger(height))
      throw new BusinessError('HEIGHT_UNAVAILABLE');
    const bytes = request.encode(request.fromPartial(input as never) as never).finish();
    const key = JSON.stringify([service, method, Array.from(bytes), at.height]);
    let work = this.inFlight.get(key);
    if (!work) {
      if (this.inFlight.size >= 64)
        throw new BusinessError('CONFIG_UNAVAILABLE', 'Too many pending queries');
      work = (async (): Promise<NodeResult<unknown>> => {
        const chainId = await this.chain();
        if (chainId !== this.expectedChain) throw new BusinessError('WRONG_CHAIN');
        const result = await this.query.queryAbci(`/${service}.Query/${method}`, bytes, height);
        if (
          !Number.isSafeInteger(result.height) ||
          result.height < 1 ||
          (height !== undefined && height !== result.height)
        )
          throw new BusinessError('HEIGHT_UNAVAILABLE');
        if (result.value.byteLength > 1048576)
          throw new BusinessError('CONFIG_UNAVAILABLE', 'Query response limit exceeded');
        return {
          chainId,
          height: String(result.height),
          data: normalized(response.decode(result.value)),
        };
      })();
      this.inFlight.set(key, work);
      work.finally(() => this.inFlight.delete(key)).catch(() => undefined);
    }
    return new Promise((resolve, reject) => {
      const abort = (): void => {
        cleanup();
        reject(new BusinessError('ABORTED'));
      };
      const timer = setTimeout(() => {
        cleanup();
        reject(new BusinessError('TIMEOUT'));
      }, 10000);
      const cleanup = (): void => {
        clearTimeout(timer);
        at.signal?.removeEventListener('abort', abort);
      };
      at.signal?.addEventListener('abort', abort, { once: true });
      if (at.signal?.aborted === true) {
        abort();
        return;
      }
      work!.then(
        (value) => {
          cleanup();
          resolve(value as NodeResult<Normalized<R>>);
        },
        (error) => {
          cleanup();
          reject(error);
        },
      );
    });
  }

  async getBtcWithdrawal(requestIdHex: string, at?: QueryAt): Promise<NodeResult<Normalized<Btc.QueryWithdrawalResponse>>> {
    if (!/^[0-9a-fA-F]{64}$/.test(requestIdHex) || /^0+$/.test(requestIdHex)) throw new BusinessError('INVALID_ARGUMENT');
    return this.raw('dydxprotocol.btcbridge', 'Withdrawal', Btc.QueryWithdrawalRequest,
      Btc.QueryWithdrawalResponse, { requestId: Uint8Array.from(Buffer.from(requestIdHex, 'hex')) }, at);
  }

  async getBankSupply(denom: string, at?: QueryAt): Promise<NodeResult<Normalized<Bank.QuerySupplyOfResponse>>> {
    if (!denom || denom.length > 128) throw new BusinessError('INVALID_ARGUMENT');
    return this.raw('cosmos.bank.v1beta1', 'SupplyOf', Bank.QuerySupplyOfRequest,
      Bank.QuerySupplyOfResponse, { denom }, at);
  }

  async getBtcUserOperationReadiness(at?: QueryAt): Promise<NodeResult<Normalized<Btc.QueryUserOperationReadinessResponse>>> {
    return this.raw('dydxprotocol.btcbridge', 'UserOperationReadiness', Btc.QueryUserOperationReadinessRequest,
      Btc.QueryUserOperationReadinessResponse, {}, at);
  }

  async getBtcStatus(at?: QueryAt): Promise<NodeResult<Normalized<Btc.QueryStatusResponse>>> {
    return this.raw('dydxprotocol.btcbridge', 'Status', Btc.QueryStatusRequest,
      Btc.QueryStatusResponse, {}, at);
  }

  async getBtcAddressPolicy(at?: QueryAt): Promise<NodeResult<Normalized<Btc.QueryTSSAddressPolicyResponse>>> {
    return this.raw('dydxprotocol.btcbridge', 'TSSAddressPolicy', Btc.QueryTSSAddressPolicyRequest,
      Btc.QueryTSSAddressPolicyResponse, {}, at);
  }

  async getBtcTssState(at?: QueryAt): Promise<NodeResult<Normalized<Btc.QueryTSSStateResponse>>> {
    return this.raw('dydxprotocol.btcbridge', 'TSSState', Btc.QueryTSSStateRequest,
      Btc.QueryTSSStateResponse, {}, at);
  }

  async getBtcWithdrawalParams(at?: QueryAt): Promise<NodeResult<Normalized<Btc.QueryWithdrawalParamsResponse>>> {
    return this.raw('dydxprotocol.btcbridge', 'WithdrawalParams', Btc.QueryWithdrawalParamsRequest,
      Btc.QueryWithdrawalParamsResponse, {}, at);
  }

  async getBtcReserveSummary(at?: QueryAt): Promise<NodeResult<Normalized<Btc.QueryReserveSummaryResponse>>> {
    return this.raw('dydxprotocol.btcbridge', 'ReserveSummary', Btc.QueryReserveSummaryRequest,
      Btc.QueryReserveSummaryResponse, {}, at);
  }

  async getBusinessAccounts(
    owner: string,
    at?: QueryAt,
  ): Promise<
    NodeResult<{
      spot: { found: boolean; id?: AccountId };
    }>
  > {
    address(owner);
    const result = await this.raw(
      'dydxprotocol.subaccounts',
      'BusinessAccounts',
      Sub.QueryBusinessAccountsRequest,
      Sub.QueryBusinessAccountsResponse,
      { owner },
      at,
    );
    if (result.data.chainId !== result.chainId) throw new BusinessError('WRONG_CHAIN');
    if (result.data.height !== result.height) throw new BusinessError('HEIGHT_UNAVAILABLE');
    const lookup = (
      entry: Normalized<Sub.BusinessAccountLookup> | undefined,
    ): { found: boolean; id?: AccountId } => {
      if (entry === undefined) throw new BusinessError('CONFIG_UNAVAILABLE');
      if (entry.found !== true) return { found: false };
      if (entry.id?.owner !== owner) throw new BusinessError('ACCOUNT_TYPE_MISMATCH');
      return { found: true, id: entry.id as AccountId };
    };
    return {
      ...result,
      data: { spot: lookup(result.data.spot) },
    };
  }

  async getBusinessAccount(
    id: AccountId,
    at?: QueryAt,
  ): Promise<NodeResult<Normalized<Sub.QuerySubaccountResponse>['subaccount']>> {
    address(id.owner);
    return this.raw(
      'dydxprotocol.subaccounts',
      'Subaccount',
      Sub.QueryGetSubaccountRequest,
      Sub.QuerySubaccountResponse,
      { owner: id.owner, number: Number(businessUint(id.number, 32)) },
      at,
    ).then((r) => {
      const account = r.data.subaccount;
      if (
        account?.id?.owner !== id.owner ||
        account.id.number !== id.number ||
        account.accountType !== '2'
      )
        throw new BusinessError('ACCOUNT_TYPE_MISMATCH');
      return { ...r, data: account };
    });
  }

  async getDefaultPerpetualAccount(
    owner: string,
    at?: QueryAt,
  ): Promise<NodeResult<Normalized<Sub.QuerySubaccountResponse>['subaccount']>> {
    address(owner);
    const result = await this.raw(
      'dydxprotocol.subaccounts',
      'Subaccount',
      Sub.QueryGetSubaccountRequest,
      Sub.QuerySubaccountResponse,
      { owner, number: 0 },
      at,
    );
    const account = result.data.subaccount;
    if (account?.id?.owner !== owner || account.id.number !== '0' || account.accountType !== '1') {
      throw new BusinessError('ACCOUNT_TYPE_MISMATCH');
    }
    return { ...result, data: account };
  }

  async getAssetConfig(
    assetId: string,
    at?: QueryAt,
  ): Promise<NodeResult<Normalized<Assets.QueryAssetResponse>['asset']>> {
    return this.raw(
      'dydxprotocol.assets',
      'Asset',
      Assets.QueryAssetRequest,
      Assets.QueryAssetResponse,
      { id: Number(businessUint(assetId, 32)) },
      at,
    ).then((r) => {
      if (r.data.asset?.id !== assetId) throw new BusinessError('CONFIG_UNAVAILABLE');
      return { ...r, data: r.data.asset };
    });
  }

  async getAssetPolicy(
    assetId: string,
    at?: QueryAt,
  ): Promise<
    NodeResult<{
      policy: Normalized<Assets.QueryAssetPolicyResponse>['policy'];
      state: Normalized<Assets.QueryAssetPolicyStateResponse>['state'];
    }>
  > {
    const input = { assetId: Number(businessUint(assetId, 32)) };
    const policy = await this.raw(
      'dydxprotocol.assets',
      'AssetPolicy',
      Assets.QueryAssetPolicyRequest,
      Assets.QueryAssetPolicyResponse,
      input,
      at,
    );
    const state = await this.raw(
      'dydxprotocol.assets',
      'AssetPolicyState',
      Assets.QueryAssetPolicyStateRequest,
      Assets.QueryAssetPolicyStateResponse,
      input,
      { ...at, height: policy.height },
    );
    if (policy.data.policy?.assetId !== assetId || state.data.state?.assetId !== assetId)
      throw new BusinessError('CONFIG_UNAVAILABLE');
    return { ...policy, data: { policy: policy.data.policy, state: state.data.state } };
  }

  async getBankAssetBalance(
    owner: string,
    assetId: string,
    at?: QueryAt,
  ): Promise<NodeResult<{ assetId: string; denom: string; denomAmount: string }>> {
    address(owner);
    const config = await this.getAssetConfig(assetId, at);
    if (config.data?.denom === undefined || config.data.denom.length === 0)
      throw new BusinessError('CONFIG_UNAVAILABLE');
    const balance = await this.raw(
      'cosmos.bank.v1beta1',
      'Balance',
      Bank.QueryBalanceRequest,
      Bank.QueryBalanceResponse,
      { address: owner, denom: config.data.denom },
      { ...at, height: config.height },
    );
    if (
      balance.data.balance?.denom !== config.data.denom ||
      !/^(0|[1-9][0-9]*)$/.test(balance.data.balance.amount)
    )
      throw new BusinessError('CONFIG_UNAVAILABLE');
    return {
      ...balance,
      data: { assetId, denom: config.data.denom, denomAmount: balance.data.balance.amount },
    };
  }

  async listSpotMarkets(
    page: { key?: string; limit?: string } = {},
    at?: QueryAt,
  ): Promise<
    NodeResult<{ markets: Normalized<Clob.QueryClobPairAllResponse>['clobPair']; nextKey?: string }>
  > {
    const limit = businessUint(page.limit ?? '50', 32, true);
    if (BigInt(limit) > BigInt(100)) throw new BusinessError('INVALID_ARGUMENT');
    if (
      page.key !== undefined &&
      (page.key.length > 4096 || Buffer.from(page.key, 'base64').toString('base64') !== page.key)
    )
      throw new BusinessError('INVALID_ARGUMENT');
    const key =
      page.key !== undefined ? Uint8Array.from(Buffer.from(page.key, 'base64')) : new Uint8Array();
    const r = await this.raw(
      'dydxprotocol.clob',
      'ClobPairAll',
      Clob.QueryAllClobPairRequest,
      Clob.QueryClobPairAllResponse,
      { pagination: { key, limit: Long.fromString(limit, true) } },
      at,
    );
    if (r.data.clobPair.length > Number(limit)) throw new BusinessError('CONFIG_UNAVAILABLE');
    return {
      ...r,
      data: {
        markets: r.data.clobPair.filter((x) => x.spotClobMetadata !== undefined),
        nextKey:
          (r.data.pagination?.nextKey?.length ?? 0) > 0
            ? Buffer.from(r.data.pagination?.nextKey ?? new Uint8Array()).toString('base64')
            : undefined,
      },
    };
  }

  async getSpotMarketConfig(
    id: string,
    at?: QueryAt,
  ): Promise<NodeResult<Normalized<Clob.QueryClobPairResponse>['clobPair']>> {
    const r = await this.raw(
      'dydxprotocol.clob',
      'ClobPair',
      Clob.QueryGetClobPairRequest,
      Clob.QueryClobPairResponse,
      { id: Number(businessUint(id, 32)) },
      at,
    );
    if (r.data.clobPair?.spotClobMetadata === undefined || r.data.clobPair.id !== id)
      throw new BusinessError('CONFIG_UNAVAILABLE');
    return { ...r, data: r.data.clobPair };
  }

  async getSpotOrderEpoch(
    id: AccountId,
    assetId: string,
    at?: QueryAt,
  ): Promise<NodeResult<Normalized<Sub.QuerySpotOrderEpochResponse>>> {
    address(id.owner);
    return this.raw(
      'dydxprotocol.subaccounts',
      'SpotOrderEpoch',
      Sub.QuerySpotOrderEpochRequest,
      Sub.QuerySpotOrderEpochResponse,
      {
        owner: id.owner,
        number: Number(businessUint(id.number, 32)),
        assetId: Number(businessUint(assetId, 32)),
      },
      at,
    );
  }

  async getSpotFeeParams(
    at?: QueryAt,
  ): Promise<NodeResult<{ tradingFeePpm: string }>> {
    const result = await this.raw(
      'dydxprotocol.feetiers',
      'SpotFeeParams',
      Fees.QuerySpotFeeParamsRequest,
      Fees.QuerySpotFeeParamsResponse,
      {},
      at,
    );
    const ppm = result.data.params?.tradingFeePpm;
    if (typeof ppm !== 'string' || !/^[1-9][0-9]*$/.test(ppm) || BigInt(ppm) > BigInt(1_000_000))
      throw new BusinessError('CONFIG_UNAVAILABLE');
    return { ...result, data: { tradingFeePpm: ppm } };
  }
}
