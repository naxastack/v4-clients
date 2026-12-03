import { EncodeObject } from '@cosmjs/proto-signing';
import { Method } from '@cosmjs/tendermint-rpc';
import { MsgCancelOrder, MsgPlaceOrder } from '@dydxprotocol/v4-proto/src/codegen/dydxprotocol/clob/tx';
import Long from 'long';

import { CompositeClient } from '../../src/clients/composite-client';
import {
  TYPE_URL_MSG_CANCEL_ORDER,
  TYPE_URL_MSG_CANCEL_WITHDRAWAL,
  TYPE_URL_MSG_PLACE_ORDER,
  TYPE_URL_MSG_REQUEST_DEPOSIT_ADDRESS,
  TYPE_URL_MSG_REQUEST_WITHDRAWAL,
} from '../../src/clients/constants';
import { generateRegistry } from '../../src/clients/lib/registry';
import {
  Composer,
  IPlaceSpotOrder,
  IRequestBtcWithdrawal,
} from '../../src/clients/modules/composer';
import { Get } from '../../src/clients/modules/get';
import { Post } from '../../src/clients/modules/post';
import { SubaccountInfo } from '../../src/clients/subaccount';
import { BroadcastMode, DenomConfig, OrderFlags } from '../../src/clients/types';
import { Order_Side, Order_TimeInForce } from '../../src/clients/modules/proto-includes';

const ADDRESS = 'dydx1alice';
const CLIENT_ID_HEX = 'ab'.repeat(16);
const REQUEST_ID_HEX = 'cd'.repeat(32);
const DESTINATION = 'bcrt1pqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqq';

function spotOrder(overrides: Partial<IPlaceSpotOrder> = {}): IPlaceSpotOrder {
  return {
    clientId: 7,
    clobPairId: 1,
    side: Order_Side.SIDE_BUY,
    quantums: '1000',
    subticks: '2000',
    timeInForce: Order_TimeInForce.TIME_IN_FORCE_UNSPECIFIED,
    orderFlags: OrderFlags.SHORT_TERM,
    goodTilBlock: 30,
    goodTilBlockTime: 0,
    maxTradingFeePpm: 1000,
    orderEpoch: '4',
    ...overrides,
  };
}

function longTermOrder(overrides: Partial<IPlaceSpotOrder> = {}): IPlaceSpotOrder {
  return spotOrder({
    orderFlags: OrderFlags.LONG_TERM,
    goodTilBlock: 0,
    goodTilBlockTime: 1_700_000_000,
    orderEpoch: '0',
    ...overrides,
  });
}

function withdrawal(overrides: Partial<IRequestBtcWithdrawal> = {}): IRequestBtcWithdrawal {
  return {
    clientIdHex: CLIENT_ID_HEX,
    destination: DESTINATION,
    grossSat: '10000',
    minReceiveSat: '9000',
    maxFeeSat: '500',
    ...overrides,
  };
}

function subaccount(): SubaccountInfo {
  return { address: ADDRESS, subaccountNumber: 3 } as SubaccountInfo;
}

describe('spot and BTC user transactions', () => {
  const composer = new Composer();

  it('builds a short-term and long-term spot order from the caller strings', () => {
    const short = composer.composeMsgPlaceSpotOrder(ADDRESS, 3, spotOrder({
      quantums: '9007199254740993',
      subticks: '5',
      orderEpoch: '9007199254740993',
      timeInForce: Order_TimeInForce.TIME_IN_FORCE_IOC,
    }));
    const long = composer.composeMsgPlaceSpotOrder(ADDRESS, 3, longTermOrder());
    const shortOrder = (short.value as MsgPlaceOrder).order!;
    const longOrder = (long.value as MsgPlaceOrder).order!;

    expect(short.typeUrl).toBe(TYPE_URL_MSG_PLACE_ORDER);
    expect(shortOrder.orderId?.orderFlags).toBe(OrderFlags.SHORT_TERM);
    expect(shortOrder.quantums.toString()).toBe('9007199254740993');
    expect(shortOrder.subticks.toString()).toBe('5');
    expect(shortOrder.orderEpoch.toString()).toBe('9007199254740993');
    expect(shortOrder.maxTradingFeePpm).toBe(1000);
    expect(shortOrder.goodTilBlock).toBe(30);
    expect(shortOrder.goodTilBlockTime).toBeUndefined();
    expect(shortOrder.timeInForce).toBe(Order_TimeInForce.TIME_IN_FORCE_IOC);
    expect(shortOrder.reduceOnly).toBe(false);
    expect(Number('9007199254740993').toString()).not.toBe('9007199254740993');

    expect(longOrder.orderId?.orderFlags).toBe(OrderFlags.LONG_TERM);
    expect(longOrder.orderEpoch.toString()).toBe('0');
    expect(longOrder.timeInForce).toBe(Order_TimeInForce.TIME_IN_FORCE_UNSPECIFIED);
    expect(longOrder.goodTilBlock).toBeUndefined();
    expect(longOrder.goodTilBlockTime).toBe(1_700_000_000);
  });

  it('builds a spot cancel for each supported flag', () => {
    const short = composer.composeMsgCancelSpotOrder(ADDRESS, 3, {
      clientId: 7,
      clobPairId: 1,
      orderFlags: OrderFlags.SHORT_TERM,
      goodTilBlock: 40,
    });
    const long = composer.composeMsgCancelSpotOrder(ADDRESS, 3, {
      clientId: 7,
      clobPairId: 1,
      orderFlags: OrderFlags.LONG_TERM,
      goodTilBlockTime: 1_700_000_100,
    });
    const shortMsg = short.value as MsgCancelOrder;
    const longMsg = long.value as MsgCancelOrder;

    expect(short.typeUrl).toBe(TYPE_URL_MSG_CANCEL_ORDER);
    expect(shortMsg.goodTilBlock).toBe(40);
    expect(shortMsg.goodTilBlockTime).toBeUndefined();
    expect(longMsg.goodTilBlock).toBeUndefined();
    expect(longMsg.goodTilBlockTime).toBe(1_700_000_100);
  });

  it('rejects invalid spot orders before they can be sent', () => {
    const rejected = [
      spotOrder({ orderFlags: OrderFlags.CONDITIONAL }),
      spotOrder({ maxTradingFeePpm: 0 }),
      spotOrder({ maxTradingFeePpm: 1_000_001 }),
      longTermOrder({ orderEpoch: '1' }),
      longTermOrder({ timeInForce: Order_TimeInForce.TIME_IN_FORCE_IOC }),
      spotOrder({ timeInForce: Order_TimeInForce.TIME_IN_FORCE_FILL_OR_KILL }),
      spotOrder({ side: Order_Side.SIDE_UNSPECIFIED }),
      spotOrder({ goodTilBlockTime: 5 }),
      longTermOrder({ goodTilBlock: 5 }),
    ];
    for (const order of rejected) {
      expect(() => composer.composeMsgPlaceSpotOrder(ADDRESS, 3, order)).toThrow();
    }
  });

  it('builds the three BTC user messages and keeps satoshis exact', () => {
    const deposit = composer.composeMsgRequestDepositAddress(ADDRESS, {
      network: 'regtest',
      ruleVersion: 1,
    });
    const request = composer.composeMsgRequestWithdrawal(ADDRESS, withdrawal({
      grossSat: '2100000000000000',
      minReceiveSat: '1',
      maxFeeSat: '1',
    }));
    const cancel = composer.composeMsgCancelWithdrawal(ADDRESS, { requestIdHex: REQUEST_ID_HEX });

    expect(deposit.typeUrl).toBe(TYPE_URL_MSG_REQUEST_DEPOSIT_ADDRESS);
    expect(deposit.value).toMatchObject({ sender: ADDRESS, network: 'regtest', ruleVersion: 1 });
    expect(request.typeUrl).toBe(TYPE_URL_MSG_REQUEST_WITHDRAWAL);
    expect(request.value).toMatchObject({
      owner: ADDRESS,
      destination: DESTINATION,
    });
    expect((request.value as { grossSat: Long }).grossSat.toString()).toBe('2100000000000000');
    expect((request.value as { clientId: Uint8Array }).clientId).toEqual(
      Uint8Array.from(Buffer.from(CLIENT_ID_HEX, 'hex')),
    );
    expect(cancel.typeUrl).toBe(TYPE_URL_MSG_CANCEL_WITHDRAWAL);
    expect((cancel.value as { requestId: Uint8Array }).requestId).toEqual(
      Uint8Array.from(Buffer.from(REQUEST_ID_HEX, 'hex')),
    );
  });

  it('rejects invalid BTC messages locally', () => {
    expect(() => composer.composeMsgRequestDepositAddress(ADDRESS, {
      network: 'mainnet',
      ruleVersion: 1,
    })).toThrow(/regtest/);
    expect(() => composer.composeMsgRequestDepositAddress(ADDRESS, {
      network: 'regtest',
      ruleVersion: 2,
    })).toThrow(/ruleVersion/);
    expect(() => composer.composeMsgRequestWithdrawal(ADDRESS, withdrawal({
      clientIdHex: 'aa',
    }))).toThrow(/clientId/);
    expect(() => composer.composeMsgRequestWithdrawal(ADDRESS, withdrawal({
      destination: 'bc1pqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqq',
    }))).toThrow(/destination/);
    expect(() => composer.composeMsgRequestWithdrawal(ADDRESS, withdrawal({
      minReceiveSat: '10000',
    }))).toThrow(/minReceiveSat/);
    expect(() => composer.composeMsgRequestWithdrawal(ADDRESS, withdrawal({
      grossSat: '2100000000000001',
      minReceiveSat: '1',
      maxFeeSat: '1',
    }))).toThrow(/grossSat/);
    expect(() => composer.composeMsgCancelWithdrawal(ADDRESS, {
      requestIdHex: '00'.repeat(32),
    })).toThrow(/requestId/);
    expect(() => composer.composeMsgCancelWithdrawal(ADDRESS, {
      requestIdHex: 'abcd',
    })).toThrow(/requestId/);
  });

  it('leaves perpetual orders with zero spot-only fields', () => {
    const msg = composer.composeMsgPlaceOrder(
      ADDRESS,
      0,
      1,
      1,
      OrderFlags.SHORT_TERM,
      20,
      0,
      Order_Side.SIDE_BUY,
      Long.fromInt(1),
      Long.fromInt(1),
      Order_TimeInForce.TIME_IN_FORCE_UNSPECIFIED,
      false,
      0,
    );
    const order = (msg.value as MsgPlaceOrder).order!;
    expect(order.maxTradingFeePpm).toBe(0);
    expect(order.orderEpoch.toString()).toBe('0');
  });

  it('registers and encodes the three BTC messages', () => {
    const registry = generateRegistry();
    const messages = [
      composer.composeMsgRequestDepositAddress(ADDRESS, { network: 'regtest', ruleVersion: 1 }),
      composer.composeMsgRequestWithdrawal(ADDRESS, withdrawal()),
      composer.composeMsgCancelWithdrawal(ADDRESS, { requestIdHex: REQUEST_ID_HEX }),
    ];
    for (const message of messages) {
      const encoded = registry.encodeAsAny(message);
      expect(encoded.typeUrl).toBe(message.typeUrl);
      expect(encoded.value.length).toBeGreaterThan(0);
    }
  });

  it('uses the order broadcast path for spot and commit for BTC', async () => {
    const post = new Post(
      {} as Get,
      'localdydxprotocol',
      {
        USDC_DENOM: 'uusdc',
        USDC_DECIMALS: 6,
        CHAINTOKEN_DENOM: 'adv4tnt',
        CHAINTOKEN_DECIMALS: 18,
      } as DenomConfig,
    );
    const seen: Array<{ zeroFee: boolean; mode: BroadcastMode; typeUrl: string; hasAccount: boolean }> = [];
    jest.spyOn(post, 'account').mockResolvedValue({
      address: ADDRESS,
      pubkey: null,
      accountNumber: 1,
      sequence: 1,
    });
    jest.spyOn(post, 'send').mockImplementation(async (
      _subaccount,
      messaging,
      zeroFee,
      _gasPrice,
      _memo,
      broadcastMode,
      account,
    ) => {
      const msgs = await messaging();
      const mode = broadcastMode ?? (post as unknown as {
        defaultBroadcastMode: (messages: EncodeObject[]) => BroadcastMode;
      }).defaultBroadcastMode(msgs);
      seen.push({
        zeroFee,
        mode,
        typeUrl: msgs[0].typeUrl,
        hasAccount: account !== undefined,
      });
      return {} as never;
    });

    const wallet = subaccount();
    await post.placeSpotOrder(wallet, spotOrder());
    await post.placeSpotOrder(wallet, longTermOrder());
    await post.cancelSpotOrder(wallet, {
      clientId: 7,
      clobPairId: 1,
      orderFlags: OrderFlags.SHORT_TERM,
      goodTilBlock: 40,
    });
    await post.requestBtcDepositAddress(wallet, { network: 'regtest', ruleVersion: 1 });
    await post.requestBtcWithdrawal(wallet, withdrawal());
    await post.cancelBtcWithdrawal(wallet, { requestIdHex: REQUEST_ID_HEX });

    expect(seen).toEqual([
      { zeroFee: true, mode: Method.BroadcastTxSync, typeUrl: TYPE_URL_MSG_PLACE_ORDER, hasAccount: true },
      { zeroFee: true, mode: Method.BroadcastTxCommit, typeUrl: TYPE_URL_MSG_PLACE_ORDER, hasAccount: true },
      { zeroFee: true, mode: Method.BroadcastTxSync, typeUrl: TYPE_URL_MSG_CANCEL_ORDER, hasAccount: true },
      { zeroFee: true, mode: Method.BroadcastTxCommit, typeUrl: TYPE_URL_MSG_REQUEST_DEPOSIT_ADDRESS, hasAccount: false },
      { zeroFee: false, mode: Method.BroadcastTxCommit, typeUrl: TYPE_URL_MSG_REQUEST_WITHDRAWAL, hasAccount: false },
      { zeroFee: false, mode: Method.BroadcastTxCommit, typeUrl: TYPE_URL_MSG_CANCEL_WITHDRAWAL, hasAccount: false },
    ]);
  });

  it('pays the registered average chain-token fee for a deposit address and leaves spot fees empty', async () => {
    const post = new Post(
      {} as Get,
      'localdydxprotocol',
      {
        USDC_DENOM: 'uusdc',
        USDC_DECIMALS: 6,
        CHAINTOKEN_DENOM: 'adv4tnt',
        CHAINTOKEN_DECIMALS: 18,
      } as DenomConfig,
    );
    const fees: Array<{ gas: string; amount: Array<{ denom: string; amount: string }> }> = [];
    const keptFee: boolean[] = [];
    const keplr = {
      defaultOptions: { sign: { preferNoSetFee: false, disableBalanceCheck: false } },
    };
    (globalThis as { keplr?: typeof keplr }).keplr = keplr;
    const wallet = {
      address: ADDRESS,
      subaccountNumber: 0,
      signingWallet: {
        signTransaction: async (
          _messages: EncodeObject[],
          _options: unknown,
          fee: { gas: string; amount: Array<{ denom: string; amount: string }> },
        ) => {
          keptFee.push(
            keplr.defaultOptions.sign.preferNoSetFee &&
              keplr.defaultOptions.sign.disableBalanceCheck,
          );
          fees.push(fee);
          return new Uint8Array();
        },
      },
    } as unknown as SubaccountInfo;
    jest.spyOn(post, 'account').mockResolvedValue({
      address: ADDRESS,
      pubkey: null,
      accountNumber: 1,
      sequence: 0,
    });
    jest.spyOn(post, 'sendSignedTransaction').mockResolvedValue({} as never);

    await post.requestBtcDepositAddress(wallet, { network: 'regtest', ruleVersion: 1 });
    await post.placeSpotOrder(wallet, spotOrder());

    expect(keptFee).toEqual([true, false]);
    expect(keplr.defaultOptions).toEqual({
      sign: { preferNoSetFee: false, disableBalanceCheck: false },
    });
    expect(fees).toEqual([
      { gas: '1000000', amount: [{ denom: 'adv4tnt', amount: '30000000000000000' }] },
      { gas: '1000000', amount: [] },
    ]);
    delete (globalThis as { keplr?: typeof keplr }).keplr;
  });

  it('does not send a spot or BTC message rejected locally', async () => {
    const post = new Post({} as Get, 'localdydxprotocol', {
      USDC_DENOM: 'uusdc',
      USDC_DECIMALS: 6,
      CHAINTOKEN_DENOM: 'adv4tnt',
      CHAINTOKEN_DECIMALS: 18,
    } as DenomConfig);
    const send = jest.spyOn(post, 'send').mockResolvedValue({} as never);
    const wallet = subaccount();

    await expect(post.placeSpotOrder(wallet, longTermOrder({ orderEpoch: '9' }))).rejects.toThrow(/epoch/);
    await expect(post.requestBtcDepositAddress(wallet, {
      network: 'testnet',
      ruleVersion: 1,
    })).rejects.toThrow(/regtest/);
    await expect(post.cancelBtcWithdrawal(wallet, {
      requestIdHex: '00'.repeat(32),
    })).rejects.toThrow(/requestId/);
    expect(send).not.toHaveBeenCalled();
  });

  it('forwards the five public methods without changing their arguments', async () => {
    const post = {
      placeSpotOrder: jest.fn().mockResolvedValue('placed'),
      cancelSpotOrder: jest.fn().mockResolvedValue('cancelled'),
      requestBtcDepositAddress: jest.fn().mockResolvedValue('address'),
      requestBtcWithdrawal: jest.fn().mockResolvedValue('withdrawal'),
      cancelBtcWithdrawal: jest.fn().mockResolvedValue('cancel'),
    };
    const client = Object.create(CompositeClient.prototype) as CompositeClient;
    (client as unknown as { _validatorClient: { post: typeof post } })._validatorClient = { post };
    const wallet = subaccount();
    const order = spotOrder();
    const cancel = {
      clientId: 7,
      clobPairId: 1,
      orderFlags: OrderFlags.SHORT_TERM,
      goodTilBlock: 40,
    };
    const deposit = { network: 'regtest', ruleVersion: 1 };
    const request = withdrawal();
    const btcCancel = { requestIdHex: REQUEST_ID_HEX };

    await client.placeSpotOrder(wallet, order);
    await client.cancelSpotOrder(wallet, cancel);
    await client.requestBtcDepositAddress(wallet, deposit);
    await client.requestBtcWithdrawal(wallet, request);
    await client.cancelBtcWithdrawal(wallet, btcCancel);

    expect(post.placeSpotOrder).toHaveBeenCalledWith(wallet, order);
    expect(post.cancelSpotOrder).toHaveBeenCalledWith(wallet, cancel);
    expect(post.requestBtcDepositAddress).toHaveBeenCalledWith(wallet, deposit);
    expect(post.requestBtcWithdrawal).toHaveBeenCalledWith(wallet, request);
    expect(post.cancelBtcWithdrawal).toHaveBeenCalledWith(wallet, btcCancel);
  });
});
