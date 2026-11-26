/* eslint-disable comma-dangle */
/* eslint-disable @typescript-eslint/quotes */
import { EncodeObject, Registry } from '@cosmjs/proto-signing';
import { MsgWithdrawDelegatorReward } from '@dydxprotocol/v4-proto/src/codegen/cosmos/distribution/v1beta1/tx';
import { MsgSubmitProposal } from '@dydxprotocol/v4-proto/src/codegen/cosmos/gov/v1/tx';
import {
  MsgDelegate,
  MsgUndelegate,
} from '@dydxprotocol/v4-proto/src/codegen/cosmos/staking/v1beta1/tx';
import {
  MsgAddAuthenticator,
  MsgRemoveAuthenticator,
} from '@dydxprotocol/v4-proto/src/codegen/dydxprotocol/accountplus/tx';
import { MsgRegisterAffiliate } from '@dydxprotocol/v4-proto/src/codegen/dydxprotocol/affiliates/tx';
import {
  MsgCancelWithdrawal,
  MsgRequestDepositAddress,
  MsgRequestWithdrawal,
} from '@dydxprotocol/v4-proto/src/codegen/dydxprotocol/btcbridge/btcbridge';
import { ClobPair_Status } from '@dydxprotocol/v4-proto/src/codegen/dydxprotocol/clob/clob_pair';
import {
  LeverageEntry,
  MsgBatchCancel,
  MsgCreateClobPair,
  MsgUpdateClobPair,
  MsgUpdateLeverage,
  OrderBatch,
} from '@dydxprotocol/v4-proto/src/codegen/dydxprotocol/clob/tx';
import { MsgDelayMessage } from '@dydxprotocol/v4-proto/src/codegen/dydxprotocol/delaymsg/tx';
import { PerpetualMarketType } from '@dydxprotocol/v4-proto/src/codegen/dydxprotocol/perpetuals/perpetual';
import { MsgCreatePerpetual } from '@dydxprotocol/v4-proto/src/codegen/dydxprotocol/perpetuals/tx';
import { MsgCreateOracleMarket } from '@dydxprotocol/v4-proto/src/codegen/dydxprotocol/prices/tx';
import {
  MsgDepositToMegavault,
  MsgWithdrawFromMegavault,
} from '@dydxprotocol/v4-proto/src/codegen/dydxprotocol/vault/tx';
import { MsgSend } from 'cosmjs-types/cosmos/bank/v1beta1/tx';
import { Coin } from 'cosmjs-types/cosmos/base/v1beta1/coin';
import { Any } from 'cosmjs-types/google/protobuf/any';
import Long from 'long';
import protobuf from 'protobufjs';

import {
  GOV_MODULE_ADDRESS,
  DELAYMSG_MODULE_ADDRESS,
  TYPE_URL_MSG_SEND,
  TYPE_URL_MSG_SUBMIT_PROPOSAL,
  TYPE_URL_MSG_PLACE_ORDER,
  TYPE_URL_MSG_CANCEL_ORDER,
  TYPE_URL_MSG_CREATE_CLOB_PAIR,
  TYPE_URL_MSG_UPDATE_CLOB_PAIR,
  TYPE_URL_MSG_DELAY_MESSAGE,
  TYPE_URL_MSG_CREATE_PERPETUAL,
  TYPE_URL_MSG_CREATE_ORACLE_MARKET,
  TYPE_URL_MSG_CREATE_TRANSFER,
  TYPE_URL_MSG_WITHDRAW_FROM_SUBACCOUNT,
  TYPE_URL_MSG_DEPOSIT_TO_SUBACCOUNT,
  TYPE_URL_MSG_DELEGATE,
  TYPE_URL_MSG_UNDELEGATE,
  TYPE_URL_MSG_WITHDRAW_DELEGATOR_REWARD,
  TYPE_URL_BATCH_CANCEL,
  TYPE_URL_MSG_REGISTER_AFFILIATE,
  TYPE_URL_MSG_DEPOSIT_TO_MEGAVAULT,
  TYPE_URL_MSG_WITHDRAW_FROM_MEGAVAULT,
  TYPE_URL_MSG_CREATE_MARKET_PERMISSIONLESS,
  TYPE_URL_MSG_ADD_AUTHENTICATOR,
  TYPE_URL_MSG_REMOVE_AUTHENTICATOR,
  AuthenticatorType,
  TYPE_URL_MSG_UPDATE_LEVERAGE,
  TYPE_URL_MSG_REQUEST_DEPOSIT_ADDRESS,
  TYPE_URL_MSG_REQUEST_WITHDRAWAL,
  TYPE_URL_MSG_CANCEL_WITHDRAWAL,
} from '../constants';
import {
  DenomConfig,
  ITwapParameters,
  IBuilderCodeParameters,
  OrderFlags,
} from '../types';
import {
  OrderId,
  Order,
  Order_ConditionType,
  Order_Side,
  Order_TimeInForce,
  MsgPlaceOrder,
  MsgCancelOrder,
  SubaccountId,
  MsgCreateMarketPermissionless,
  MsgCreateTransfer,
  Transfer,
  MsgDepositToSubaccount,
  MsgWithdrawFromSubaccount,
} from './proto-includes';

protobuf.util.Long = Long;
protobuf.configure();

const UINT64_MAX = BigInt('18446744073709551615');
const MAX_GROSS_SAT = BigInt('2100000000000000');

export interface IPlaceSpotOrder {
  clientId: number;
  clobPairId: number;
  side: Order_Side;
  quantums: string;
  subticks: string;
  timeInForce: Order_TimeInForce;
  orderFlags: number;
  goodTilBlock?: number;
  goodTilBlockTime?: number;
  maxTradingFeePpm: number;
  orderEpoch: string;
}

export interface ICancelSpotOrder {
  clientId: number;
  clobPairId: number;
  orderFlags: number;
  goodTilBlock?: number;
  goodTilBlockTime?: number;
}

export interface IRequestBtcDepositAddress {
  network: string;
  ruleVersion: number;
}

export interface IRequestBtcWithdrawal {
  clientIdHex: string;
  destination: string;
  grossSat: string;
  minReceiveSat: string;
  maxFeeSat: string;
}

export interface ICancelBtcWithdrawal {
  requestIdHex: string;
}

function requireUint32(value: number, field: string): void {
  if (!Number.isInteger(value) || value < 0 || value > 4294967295) {
    throw new Error(`${field} must be a uint32`);
  }
}

function parseUint64(value: string, field: string): Long {
  if (!/^(0|[1-9][0-9]*)$/.test(value)) {
    throw new Error(`${field} must be a decimal string`);
  }
  if (BigInt(value) > UINT64_MAX) {
    throw new Error(`${field} exceeds uint64`);
  }
  return Long.fromString(value, true);
}

function requirePositiveUint64(value: string, field: string): Long {
  const parsed = parseUint64(value, field);
  if (parsed.isZero()) {
    throw new Error(`${field} must be greater than zero`);
  }
  return parsed;
}

function decodeFixedHex(value: string, bytes: number, field: string): Uint8Array {
  if (!new RegExp(`^[0-9a-fA-F]{${bytes * 2}}$`).test(value)) {
    throw new Error(`${field} must be ${bytes * 2} hex characters`);
  }
  const out = new Uint8Array(bytes);
  for (let i = 0; i < bytes; i += 1) {
    out[i] = Number.parseInt(value.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

function assertSpotFlags(orderFlags: number): void {
  if (orderFlags !== OrderFlags.SHORT_TERM && orderFlags !== OrderFlags.LONG_TERM) {
    throw new Error('spot order flags must be short-term or long-term');
  }
}

function assertSpotGoodTil(
  orderFlags: number,
  goodTilBlock: number,
  goodTilBlockTime: number,
): void {
  requireUint32(goodTilBlock, 'goodTilBlock');
  requireUint32(goodTilBlockTime, 'goodTilBlockTime');
  if (orderFlags === OrderFlags.SHORT_TERM) {
    if (goodTilBlock === 0) {
      throw new Error('goodTilBlock must be set for a short-term spot order');
    }
    if (goodTilBlockTime !== 0) {
      throw new Error('goodTilBlockTime must be unset for a short-term spot order');
    }
    return;
  }
  if (goodTilBlockTime === 0) {
    throw new Error('goodTilBlockTime must be set for a long-term spot order');
  }
  if (goodTilBlock !== 0) {
    throw new Error('goodTilBlock must be unset for a long-term spot order');
  }
}

export class Composer {
  // ------------ x/clob ------------
  public composeMsgPlaceOrder(
    address: string,
    subaccountNumber: number,
    clientId: number,
    clobPairId: number,
    orderFlags: number,
    goodTilBlock: number,
    goodTilBlockTime: number,
    side: Order_Side,
    quantums: Long,
    subticks: Long,
    timeInForce: Order_TimeInForce,
    reduceOnly: boolean,
    clientMetadata: number,
    conditionType: Order_ConditionType = Order_ConditionType.CONDITION_TYPE_UNSPECIFIED,
    conditionalOrderTriggerSubticks: Long = Long.fromInt(0),
    twapParameters?: ITwapParameters,
    builderCodeParameters?: IBuilderCodeParameters,
    orderRouterAddress: string = '',
  ): EncodeObject {
    this.validateGoodTilBlockAndTime(orderFlags, goodTilBlock, goodTilBlockTime);

    const subaccountId: SubaccountId = {
      owner: address,
      number: subaccountNumber,
    };

    const orderId: OrderId = {
      subaccountId,
      clientId,
      orderFlags,
      clobPairId,
    };

    const order: Order = {
      orderId,
      side,
      quantums,
      subticks,
      goodTilBlock: goodTilBlock === 0 ? undefined : goodTilBlock,
      goodTilBlockTime: goodTilBlock === 0 ? goodTilBlockTime : undefined,
      timeInForce,
      reduceOnly,
      clientMetadata: clientMetadata ?? 0,
      conditionType,
      conditionalOrderTriggerSubticks,
      twapParameters,
      builderCodeParameters,
      orderRouterAddress,
      maxTradingFeePpm: 0,
      orderEpoch: Long.UZERO,
    };
    const msg: MsgPlaceOrder = {
      order,
    };
    return {
      typeUrl: TYPE_URL_MSG_PLACE_ORDER,
      value: msg,
    };
  }

  public composeMsgCancelOrder(
    address: string,
    subaccountNumber: number,
    clientId: number,
    clobPairId: number,
    orderFlags: number,
    goodTilBlock: number,
    goodTilBlockTime: number,
  ): EncodeObject {
    this.validateGoodTilBlockAndTime(orderFlags, goodTilBlock, goodTilBlockTime);

    const subaccountId: SubaccountId = {
      owner: address,
      number: subaccountNumber,
    };

    const orderId: OrderId = {
      subaccountId,
      clientId,
      orderFlags,
      clobPairId,
    };

    const msg: MsgCancelOrder = {
      orderId,
      goodTilBlock: goodTilBlock === 0 ? undefined : goodTilBlock,
      goodTilBlockTime: goodTilBlock === 0 ? goodTilBlockTime : undefined,
    };

    return {
      typeUrl: TYPE_URL_MSG_CANCEL_ORDER,
      value: msg,
    };
  }

  public composeMsgPlaceSpotOrder(
    address: string,
    subaccountNumber: number,
    order: IPlaceSpotOrder,
  ): EncodeObject {
    requireUint32(subaccountNumber, 'subaccountNumber');
    requireUint32(order.clientId, 'clientId');
    requireUint32(order.clobPairId, 'clobPairId');
    assertSpotFlags(order.orderFlags);
    const goodTilBlock = order.goodTilBlock ?? 0;
    const goodTilBlockTime = order.goodTilBlockTime ?? 0;
    assertSpotGoodTil(order.orderFlags, goodTilBlock, goodTilBlockTime);
    if (order.side !== Order_Side.SIDE_BUY && order.side !== Order_Side.SIDE_SELL) {
      throw new Error('spot order side must be buy or sell');
    }
    const shortTermTimeInForce = order.orderFlags === OrderFlags.SHORT_TERM
      && (
        order.timeInForce === Order_TimeInForce.TIME_IN_FORCE_UNSPECIFIED
        || order.timeInForce === Order_TimeInForce.TIME_IN_FORCE_IOC
        || order.timeInForce === Order_TimeInForce.TIME_IN_FORCE_POST_ONLY
      );
    if (order.orderFlags === OrderFlags.LONG_TERM
      && order.timeInForce !== Order_TimeInForce.TIME_IN_FORCE_UNSPECIFIED) {
      throw new Error('spot long-term orders require unspecified time in force');
    }
    if (order.orderFlags === OrderFlags.SHORT_TERM && !shortTermTimeInForce) {
      throw new Error('spot short-term time in force is not supported');
    }
    if (!Number.isInteger(order.maxTradingFeePpm)
      || order.maxTradingFeePpm < 1
      || order.maxTradingFeePpm > 1_000_000) {
      throw new Error('maxTradingFeePpm must be in 1..1000000');
    }
    const quantums = requirePositiveUint64(order.quantums, 'quantums');
    const subticks = requirePositiveUint64(order.subticks, 'subticks');
    const orderEpoch = order.orderFlags === OrderFlags.LONG_TERM
      ? this.requireZeroSpotEpoch(order.orderEpoch)
      : parseUint64(order.orderEpoch, 'orderEpoch');

    const orderId: OrderId = {
      subaccountId: {
        owner: address,
        number: subaccountNumber,
      },
      clientId: order.clientId,
      orderFlags: order.orderFlags,
      clobPairId: order.clobPairId,
    };
    const msg: MsgPlaceOrder = {
      order: {
        orderId,
        side: order.side,
        quantums,
        subticks,
        goodTilBlock: order.orderFlags === OrderFlags.SHORT_TERM ? goodTilBlock : undefined,
        goodTilBlockTime: order.orderFlags === OrderFlags.LONG_TERM ? goodTilBlockTime : undefined,
        timeInForce: order.timeInForce,
        reduceOnly: false,
        clientMetadata: 0,
        conditionType: Order_ConditionType.CONDITION_TYPE_UNSPECIFIED,
        conditionalOrderTriggerSubticks: Long.UZERO,
        orderRouterAddress: '',
        maxTradingFeePpm: order.maxTradingFeePpm,
        orderEpoch,
      },
    };
    return {
      typeUrl: TYPE_URL_MSG_PLACE_ORDER,
      value: msg,
    };
  }

  public composeMsgCancelSpotOrder(
    address: string,
    subaccountNumber: number,
    order: ICancelSpotOrder,
  ): EncodeObject {
    requireUint32(subaccountNumber, 'subaccountNumber');
    requireUint32(order.clientId, 'clientId');
    requireUint32(order.clobPairId, 'clobPairId');
    assertSpotFlags(order.orderFlags);
    const goodTilBlock = order.goodTilBlock ?? 0;
    const goodTilBlockTime = order.goodTilBlockTime ?? 0;
    assertSpotGoodTil(order.orderFlags, goodTilBlock, goodTilBlockTime);

    const msg: MsgCancelOrder = {
      orderId: {
        subaccountId: {
          owner: address,
          number: subaccountNumber,
        },
        clientId: order.clientId,
        orderFlags: order.orderFlags,
        clobPairId: order.clobPairId,
      },
      goodTilBlock: order.orderFlags === OrderFlags.SHORT_TERM ? goodTilBlock : undefined,
      goodTilBlockTime: order.orderFlags === OrderFlags.LONG_TERM ? goodTilBlockTime : undefined,
    };
    return {
      typeUrl: TYPE_URL_MSG_CANCEL_ORDER,
      value: msg,
    };
  }

  public composeMsgRequestDepositAddress(
    address: string,
    request: IRequestBtcDepositAddress,
  ): EncodeObject {
    if (request.network !== 'regtest') {
      throw new Error('deposit network must be regtest');
    }
    if (request.ruleVersion !== 1) {
      throw new Error('deposit ruleVersion must be 1');
    }
    const msg: MsgRequestDepositAddress = {
      sender: address,
      network: request.network,
      ruleVersion: request.ruleVersion,
    };
    return {
      typeUrl: TYPE_URL_MSG_REQUEST_DEPOSIT_ADDRESS,
      value: msg,
    };
  }

  public composeMsgRequestWithdrawal(
    address: string,
    request: IRequestBtcWithdrawal,
  ): EncodeObject {
    const clientId = decodeFixedHex(request.clientIdHex, 16, 'clientId');
    if (
      request.destination.length < 1
      || request.destination.length > 128
      || !/^bcrt1p[0-9a-z]+$/.test(request.destination)
    ) {
      throw new Error('destination must be a regtest taproot address');
    }
    const grossSat = requirePositiveUint64(request.grossSat, 'grossSat');
    requirePositiveUint64(request.minReceiveSat, 'minReceiveSat');
    requirePositiveUint64(request.maxFeeSat, 'maxFeeSat');
    if (BigInt(request.grossSat) > MAX_GROSS_SAT) {
      throw new Error('grossSat exceeds the bitcoin supply');
    }
    if (BigInt(request.minReceiveSat) >= BigInt(request.grossSat)) {
      throw new Error('minReceiveSat must be less than grossSat');
    }
    if (BigInt(request.maxFeeSat) >= BigInt(request.grossSat)) {
      throw new Error('maxFeeSat must be less than grossSat');
    }
    const msg: MsgRequestWithdrawal = {
      owner: address,
      clientId,
      destination: request.destination,
      grossSat,
      minReceiveSat: Long.fromString(request.minReceiveSat, true),
      maxFeeSat: Long.fromString(request.maxFeeSat, true),
    };
    return {
      typeUrl: TYPE_URL_MSG_REQUEST_WITHDRAWAL,
      value: msg,
    };
  }

  public composeMsgCancelWithdrawal(
    address: string,
    request: ICancelBtcWithdrawal,
  ): EncodeObject {
    const requestId = decodeFixedHex(request.requestIdHex, 32, 'requestId');
    if (requestId.every((byte) => byte === 0)) {
      throw new Error('requestId must not be zero');
    }
    const msg: MsgCancelWithdrawal = {
      owner: address,
      requestId,
    };
    return {
      typeUrl: TYPE_URL_MSG_CANCEL_WITHDRAWAL,
      value: msg,
    };
  }

  private requireZeroSpotEpoch(value: string): Long {
    if (value !== '0') {
      throw new Error('spot long-term order epoch must be zero');
    }
    return Long.UZERO;
  }

  public composeMsgBatchCancelShortTermOrders(
    address: string,
    subaccountNumber: number,
    shortTermCancels: OrderBatch[],
    goodTilBlock: number,
  ): EncodeObject {
    const subaccountId: SubaccountId = {
      owner: address,
      number: subaccountNumber,
    };

    const msg: MsgBatchCancel = {
      subaccountId,
      shortTermCancels,
      goodTilBlock,
    };

    return {
      typeUrl: TYPE_URL_BATCH_CANCEL,
      value: msg,
    };
  }

  public composeMsgCreateClobPair(
    clobId: number,
    perpetualId: number,
    quantumConversionExponent: number,
    stepBaseQuantums: Long,
    subticksPerTick: number,
  ): EncodeObject {
    const msg: MsgCreateClobPair = {
      // uses x/gov module account since creating the clob pair is a governance action.
      authority: GOV_MODULE_ADDRESS,
      clobPair: {
        id: clobId,
        perpetualClobMetadata: {
          perpetualId,
        },
        quantumConversionExponent,
        stepBaseQuantums,
        subticksPerTick,
        status: ClobPair_Status.STATUS_INITIALIZING,
      },
    };

    return {
      typeUrl: TYPE_URL_MSG_CREATE_CLOB_PAIR,
      value: msg,
    };
  }

  public composeMsgUpdateClobPair(
    clobId: number,
    perpetualId: number,
    quantumConversionExponent: number,
    stepBaseQuantums: Long,
    subticksPerTick: number,
  ): EncodeObject {
    const msg: MsgUpdateClobPair = {
      // uses x/delaymsg module account since updating the clob pair is a delayedmsg action.
      authority: DELAYMSG_MODULE_ADDRESS,
      clobPair: {
        id: clobId,
        perpetualClobMetadata: {
          perpetualId,
        },
        quantumConversionExponent,
        stepBaseQuantums,
        subticksPerTick,
        status: ClobPair_Status.STATUS_ACTIVE,
      },
    };

    return {
      typeUrl: TYPE_URL_MSG_UPDATE_CLOB_PAIR,
      value: msg,
    };
  }

  public composeMsgUpdateLeverage(
    address: string,
    subaccountNumber: number,
    entries: LeverageEntry[],
  ): EncodeObject {
    const subaccountId: SubaccountId = {
      owner: address,
      number: subaccountNumber,
    };

    const msg: MsgUpdateLeverage = {
      subaccountId,
      clobPairLeverage: entries,
    };

    return {
      typeUrl: TYPE_URL_MSG_UPDATE_LEVERAGE,
      value: msg,
    };
  }

  // ------------ x/sending ------------
  public composeMsgTransfer(
    address: string,
    subaccountNumber: number,
    recipientAddress: string,
    recipientSubaccountNumber: number,
    assetId: number,
    amount: Long,
  ): EncodeObject {
    const sender: SubaccountId = {
      owner: address,
      number: subaccountNumber,
    };
    const recipient: SubaccountId = {
      owner: recipientAddress,
      number: recipientSubaccountNumber,
    };

    const transfer: Transfer = {
      sender,
      recipient,
      assetId,
      amount,
    };

    const msg: MsgCreateTransfer = {
      transfer,
    };

    return {
      typeUrl: TYPE_URL_MSG_CREATE_TRANSFER,
      value: msg,
    };
  }

  public composeMsgDepositToSubaccount(
    address: string,
    subaccountNumber: number,
    assetId: number,
    quantums: Long,
  ): EncodeObject {
    const recipient: SubaccountId = {
      owner: address,
      number: subaccountNumber,
    };

    const msg: MsgDepositToSubaccount = {
      sender: address,
      recipient,
      assetId,
      quantums,
    };

    return {
      typeUrl: TYPE_URL_MSG_DEPOSIT_TO_SUBACCOUNT,
      value: msg,
    };
  }

  public composeMsgWithdrawFromSubaccount(
    address: string,
    subaccountNumber: number,
    assetId: number,
    quantums: Long,
    recipient: string = address,
  ): EncodeObject {
    const sender: SubaccountId = {
      owner: address,
      number: subaccountNumber,
    };

    const msg: MsgWithdrawFromSubaccount = {
      sender,
      recipient,
      assetId,
      quantums,
    };

    return {
      typeUrl: TYPE_URL_MSG_WITHDRAW_FROM_SUBACCOUNT,
      value: msg,
    };
  }

  // ------------ x/bank ------------
  public composeMsgSendToken(
    address: string,
    recipient: string,
    coinDenom: string,
    quantums: string,
  ): EncodeObject {
    const coin: Coin = {
      denom: coinDenom,
      amount: quantums,
    };

    const msg: MsgSend = {
      fromAddress: address,
      toAddress: recipient,
      amount: [coin],
    };

    return {
      typeUrl: TYPE_URL_MSG_SEND,
      value: msg,
    };
  }

  // ------------ x/prices ------------
  public composeMsgCreateOracleMarket(
    marketId: number,
    pair: string,
    exponent: number,
    minExchanges: number,
    minPriceChangePpm: number,
    exchangeConfigJson: string,
  ): EncodeObject {
    const msg: MsgCreateOracleMarket = {
      // uses x/gov module account since creating the oracle market is a governance action.
      authority: GOV_MODULE_ADDRESS,
      params: {
        id: marketId,
        pair,
        exponent,
        minExchanges,
        minPriceChangePpm,
        exchangeConfigJson,
      },
    };

    return {
      typeUrl: TYPE_URL_MSG_CREATE_ORACLE_MARKET,
      value: msg,
    };
  }

  // ------------ x/perpetuals ------------
  public composeMsgCreatePerpetual(
    perpetualId: number,
    marketId: number,
    ticker: string,
    atomicResolution: number,
    liquidityTier: number,
    marketType: PerpetualMarketType,
  ): EncodeObject {
    const msg: MsgCreatePerpetual = {
      // uses x/gov module account since creating the perpetual is a governance action.
      authority: GOV_MODULE_ADDRESS,
      params: {
        id: perpetualId,
        marketId,
        ticker,
        atomicResolution,
        defaultFundingPpm: 0, // default funding should be 0 to start.
        liquidityTier,
        marketType,
      },
    };

    return {
      typeUrl: TYPE_URL_MSG_CREATE_PERPETUAL,
      value: msg,
    };
  }

  // ------------ x/delaymsg ------------
  public composeMsgDelayMessage(embeddedMsg: EncodeObject, delayBlocks: number): EncodeObject {
    const msg: MsgDelayMessage = {
      // all msgs sent to x/delay must be from x/gov module account.
      authority: GOV_MODULE_ADDRESS,
      msg: embeddedMsg,
      delayBlocks,
    };

    return {
      typeUrl: TYPE_URL_MSG_DELAY_MESSAGE,
      value: msg,
    };
  }

  // ------------ x/gov ------------
  public composeMsgSubmitProposal(
    title: string,
    initialDepositAmount: string,
    initialDepositDenomConfig: DenomConfig,
    summary: string,
    messages: EncodeObject[],
    proposer: string,
    metadata: string = '',
    expedited: boolean = false,
  ): EncodeObject {
    const initialDeposit: Coin[] = [
      {
        amount: initialDepositAmount,
        denom: initialDepositDenomConfig.CHAINTOKEN_DENOM,
      },
    ];

    const msg: MsgSubmitProposal = {
      title,
      initialDeposit,
      summary,
      messages,
      proposer,
      metadata,
      expedited,
    };

    return {
      typeUrl: TYPE_URL_MSG_SUBMIT_PROPOSAL,
      value: msg,
    };
  }

  // ------------ x/vault ------------
  public composeMsgDepositToMegavault(
    address: string,
    subaccountNumber: number,
    quoteQuantums: Uint8Array,
  ): EncodeObject {
    const subaccountId: SubaccountId = {
      owner: address,
      number: subaccountNumber,
    };

    const msg: MsgDepositToMegavault = {
      quoteQuantums,
      subaccountId,
    };

    return {
      typeUrl: TYPE_URL_MSG_DEPOSIT_TO_MEGAVAULT,
      value: msg,
    };
  }

  public composeMsgWithdrawFromMegavault(
    address: string,
    subaccountNumber: number,
    shares: Uint8Array,
    minQuoteQuantums: Uint8Array,
  ): EncodeObject {
    const subaccountId: SubaccountId = {
      owner: address,
      number: subaccountNumber,
    };

    const msg: MsgWithdrawFromMegavault = {
      minQuoteQuantums,
      shares: { numShares: shares },
      subaccountId,
    };

    return {
      typeUrl: TYPE_URL_MSG_WITHDRAW_FROM_MEGAVAULT,
      value: msg,
    };
  }

  // ------------ x/staking ------------
  public composeMsgDelegate(delegator: string, validator: string, amount: Coin): EncodeObject {
    const msg: MsgDelegate = {
      delegatorAddress: delegator,
      validatorAddress: validator,
      amount,
    };

    return {
      typeUrl: TYPE_URL_MSG_DELEGATE,
      value: msg,
    };
  }

  public composeMsgUndelegate(delegator: string, validator: string, amount: Coin): EncodeObject {
    const msg: MsgUndelegate = {
      delegatorAddress: delegator,
      validatorAddress: validator,
      amount,
    };

    return {
      typeUrl: TYPE_URL_MSG_UNDELEGATE,
      value: msg,
    };
  }

  // ------------ x/distribution ------------
  public composeMsgWithdrawDelegatorReward(delegator: string, validator: string): EncodeObject {
    const msg: MsgWithdrawDelegatorReward = {
      delegatorAddress: delegator,
      validatorAddress: validator,
    };

    return {
      typeUrl: TYPE_URL_MSG_WITHDRAW_DELEGATOR_REWARD,
      value: msg,
    };
  }

  // ------------ x/affiliates ------------
  public composeMsgRegisterAffiliate(referee: string, affiliate: string): EncodeObject {
    const msg: MsgRegisterAffiliate = {
      referee,
      affiliate,
    };

    return {
      typeUrl: TYPE_URL_MSG_REGISTER_AFFILIATE,
      value: msg,
    };
  }

  // ------------ x/listing ------------
  public composeMsgCreateMarketPermissionless(
    address: string,
    ticker: string,
    subaccountNumber: number,
  ): EncodeObject {
    const subaccountId: SubaccountId = {
      owner: address,
      number: subaccountNumber,
    };

    const msg: MsgCreateMarketPermissionless = {
      ticker,
      subaccountId,
    };

    return {
      typeUrl: TYPE_URL_MSG_CREATE_MARKET_PERMISSIONLESS,
      value: msg,
    };
  }

  // ----------- x/accountplus --------

  public composeMsgAddAuthenticator(
    address: string,
    authenticatorType: AuthenticatorType,
    data: Uint8Array,
  ): EncodeObject {
    const msg: MsgAddAuthenticator = {
      sender: address,
      authenticatorType,
      data,
    };

    return {
      typeUrl: TYPE_URL_MSG_ADD_AUTHENTICATOR,
      value: msg,
    };
  }

  public composeMsgRemoveAuthenticator(address: string, id: Long): EncodeObject {
    const msg: MsgRemoveAuthenticator = {
      sender: address,
      id,
    };

    return {
      typeUrl: TYPE_URL_MSG_REMOVE_AUTHENTICATOR,
      value: msg,
    };
  }

  // ------------ util ------------
  public validateGoodTilBlockAndTime(
    orderFlags: number,
    goodTilBlock: number,
    goodTilBlockTime: number,
  ): void {
    if (orderFlags === 0 && goodTilBlock === 0) {
      throw new Error('goodTilBlock must be set if orderFlags is 0');
    } else if (orderFlags !== 0 && goodTilBlockTime === 0) {
      throw new Error('goodTilBlockTime must be set if orderFlags is not 0');
    }
  }

  public wrapMessageAsAny(registry: Registry, message: EncodeObject): Any {
    return registry.encodeAsAny(message);
  }

  public wrapMessageArrAsAny(registry: Registry, messages: EncodeObject[]): Any[] {
    const encodedMessages: Any[] = messages.map((message: EncodeObject) =>
      this.wrapMessageAsAny(registry, message),
    );
    return encodedMessages;
  }
}
