const bankProto = require('cosmjs-types/cosmos/bank/v1beta1/query');
// Isolated SDK acceptance driver. Public deterministic test key, never real funds.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const sdk = require('../build/cjs/src/index.js');
const phrase =
  'abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about';
async function main() {
  const wallet = await sdk.LocalWallet.fromMnemonic(phrase, 'dydx');
  if (process.argv[2] === '--address') {
    console.log(wallet.address);
    return;
  }
  const config = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
  const network = new sdk.Network(
    'isolated-business',
    new sdk.IndexerConfig('http://127.0.0.1:1', 'ws://127.0.0.1:1'),
    new sdk.ValidatorConfig(config.rpc, config.chain, {
      USDC_DENOM: config.denom0,
      USDC_GAS_DENOM: 'uusdc',
      USDC_DECIMALS: 6,
      CHAINTOKEN_DENOM: 'adv4tnt',
      CHAINTOKEN_DECIMALS: 18,
    }),
  );
  const client = await sdk.CompositeClient.connect(network);
  client.setSelectedGasDenom(sdk.SelectedGasDenom.NATIVE);
  const signer = sdk.SubaccountInfo.forLocalWallet(wallet, 0);
  const api = client.validatorClient.business;
  const evidence = [];
  const rejections = [];
  const reject = async (label, fn) => {
    try {
      await fn();
    } catch (e) {
      rejections.push({ label, message: e.message.slice(0, 240) });
      return;
    }
    throw Error('Expected rejection: ' + label);
  };
  const wait = async (result) => {
    const hash = result.hash
      ? typeof result.hash === 'string'
        ? result.hash.toUpperCase()
        : Buffer.from(result.hash).toString('hex').toUpperCase()
      : result.transactionHash;
    assert.ok(hash);
    for (let i = 0; i < 100; i++) {
      const tx = await client.validatorClient.get.tendermintClient.baseClient
        .tx({ hash: Buffer.from(hash, 'hex'), prove: false })
        .catch(() => undefined);
      if (tx) {
        assert.equal(
          tx.result.code,
          0,
          JSON.stringify(tx.result, (_k, v) => (typeof v === 'bigint' ? v.toString() : v)),
        );
        evidence.push({ txhash: hash, height: String(tx.height), code: tx.result.code });
        return;
      }
      await new Promise((r) => setTimeout(r, 300));
    }
    throw Error('commit timeout ' + hash);
  };
  const initial = await api.getBusinessAccounts(wallet.address);
  assert.equal(initial.data.spot.found, false);
  assert.equal(initial.data.funding, undefined);
  await wait(await client.createBusinessAccount(signer, 'SPOT'));
  const accounts = await api.getBusinessAccounts(wallet.address);
  assert.equal(accounts.data.spot.found, true);
  assert.equal(accounts.data.funding, undefined);
  await reject('duplicate SPOT', () => client.createBusinessAccount(signer, 'SPOT'));
  const fixed = await api.getBusinessAccounts(wallet.address, { height: accounts.height });
  assert.equal(fixed.height, accounts.height);
  await api.getAssetPolicy('1', { height: accounts.height });
  await api.getSpotMarketConfig('100');
  await api.listSpotMarkets({ limit: '50' });
  await api.getSpotOrderEpoch(accounts.data.spot.id, '1');
  const balance = async (asset) => {
    const r = await api.getBusinessAccount(accounts.data.spot.id);
    const pos = r.data.assetPositions.find((p) => p.assetId === asset);
    return pos?.quantums ?? '0';
  };
  const supply = async (denom) => {
    const request=bankProto.QuerySupplyOfRequest.encode({denom}).finish();
    const response=await client.validatorClient.get.stargateQueryClient.queryAbci('/cosmos.bank.v1beta1.Query/SupplyOf',request);
    const result=bankProto.QuerySupplyOfResponse.decode(response.value);
    assert.ok(result.amount && result.amount.denom===denom);return result.amount.amount;
  };
  const assets = [];
  for (const assetId of ['0', '1']) {
    const before = await api.getBankAssetBalance(wallet.address, assetId);
    const supplyBefore=await supply(before.data.denom);
    const input = { assetId, quantums: '1000' };
    await wait(await client.depositAssetToSpot(signer, input));
    assert.equal(await balance(assetId), '1000');
    if (assetId === '1') {
      const spot = sdk.SubaccountInfo.forLocalWallet(wallet, Number(accounts.data.spot.id.number));
      const expiry = Math.floor(Date.now() / 1000) + 120;
      await wait(
        await client.placeSpotOrder(spot, {
          clientId: 2001,
          clobPairId: 100,
          side: 2,
          quantums: '500',
          subticks: '100',
          timeInForce: 0,
          orderFlags: 64,
          goodTilBlockTime: expiry,
          maxTradingFeePpm: 1000,
          orderEpoch: '0',
        }),
      );
      const reserved = await api.getBusinessAccount(accounts.data.spot.id);
      assert.equal(
        reserved.data.assetPositions.find((p) => p.assetId === '1').statefulReservedQuantums,
        '500',
      );
      await reject('reserved balance cannot withdraw', () =>
        client.withdrawAssetFromSpot(signer, input),
      );
      await wait(
        await client.cancelSpotOrder(spot, {
          clientId: 2001,
          clobPairId: 100,
          orderFlags: 64,
          goodTilBlockTime: expiry,
        }),
      );
    }
    await wait(await client.withdrawAssetFromSpot(signer, input));
    assert.equal(await balance(assetId), '0');
    const after = await api.getBankAssetBalance(wallet.address, assetId);
    assert.equal(after.data.denomAmount, before.data.denomAmount);
    const supplyAfter=await supply(after.data.denom);assert.equal(supplyAfter,supplyBefore);
    assets.push({ assetId, before: before.data, after: after.data, supplyBefore, supplyAfter });
  }
  console.log(
    JSON.stringify(
      {
        chainId: config.chain,
        owner: wallet.address,
        accounts,
        assets,
        transactions: evidence,
        rejections,
      },
      null,
      2,
    ),
  );
  client.validatorClient.get.tendermintClient.baseClient.disconnect();
}
main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
