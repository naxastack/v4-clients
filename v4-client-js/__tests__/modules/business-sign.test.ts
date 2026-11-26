import { EncodeObject } from '@cosmjs/proto-signing';
import { SubaccountInfo } from '../../src/clients/subaccount';
import { CompositeClient } from '../../src/clients/composite-client';
import { generateRegistry } from '../../src/clients/lib/registry';

const owner = 'dydx1fixture';
function fixture(): {
  c: CompositeClient;
  send: jest.Mock;
  query: jest.Mock;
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
  const c = Object.create(CompositeClient.prototype) as CompositeClient;
  Object.defineProperty(c, 'validatorClient', {
    value: {
      post: { send },
      business: {
        getBusinessAccounts: query,
        getAssetConfig: jest.fn(() => Promise.resolve({ data: { id: '1' } })),
      },
    },
  });
  return {
    c,
    send,
    query,
    signer: {
      address: owner,
      subaccountNumber: 0,
      signingWallet: { address: owner },
    } as SubaccountInfo,
  };
}
describe('explicit business message routes', () => {
  it('registers SPOT account creation and never guesses the allocated number', async () => {
    const { c, signer } = fixture();
    const [msg] = (await c.createBusinessAccount(signer, 'SPOT')) as unknown as EncodeObject[];
    expect(msg.value.owner).toBe(owner);
    expect(msg.value.accountType).toBe(2);
    expect(msg.value).not.toHaveProperty('number');
    expect(generateRegistry().encode(msg).length).toBeGreaterThan(0);
  });
  it('uses exact unsigned amounts and chain-discovered SPOT numbers', async () => {
    const { c, signer } = fixture();
    const input = { assetId: '1', quantums: '9223372036854775808' };
    const [a] = (await c.depositAssetToSpot(signer, input)) as unknown as EncodeObject[];
    expect(a.value.recipient.number).toBe(9);
    expect(a.value.assetId).toBe(1);
    expect(a.value.quantums.toString()).toBe(input.quantums);
    const [b] = (await c.withdrawAssetFromSpot(signer, input)) as unknown as EncodeObject[];
    expect(b.value.sender.number).toBe(9);
    expect(b.value.recipient).toBe(owner);
    [a, b].forEach((m) => expect(generateRegistry().encode(m).length).toBeGreaterThan(0));
  });
  it('rejects invalid deposit quantums before broadcast', async () => {
    const { c, send, signer } = fixture();
    await expect(
      c.depositAssetToSpot(signer, { assetId: '0', quantums: '0' }),
    ).rejects.toMatchObject({ code: 'INVALID_ARGUMENT' });
    expect(send).not.toHaveBeenCalled();
    await c.depositAssetToSpot(signer, { assetId: '0', quantums: '1' });
    expect(send).toHaveBeenCalledTimes(1);
  });
  it('encodes bank↔perpetual by explicit subaccount number', async () => {
    const { c, signer } = fixture();
    const input = { assetId: '0', quantums: '5', subaccountNumber: 0 };
    const [a] = (await c.depositAssetToPerpetual(signer, input)) as unknown as EncodeObject[];
    expect(a.value.recipient.number).toBe(0);
    expect(a.typeUrl).toContain('MsgDepositToSubaccount');
    const [b] = (await c.withdrawAssetFromPerpetual(signer, input)) as unknown as EncodeObject[];
    expect(b.value.sender.number).toBe(0);
    expect(b.typeUrl).toContain('MsgWithdrawFromSubaccount');
  });
  it('rejects a signer whose local wallet does not own the requested identity', async () => {
    const { c, send, signer, query } = fixture();
    const other = { ...signer, address: 'different' } as SubaccountInfo;
    await expect(c.createBusinessAccount(other, 'SPOT')).rejects.toMatchObject({
      code: 'WRONG_SIGNER',
    });
    await expect(c.depositAssetToSpot(other, { assetId: '0', quantums: '1' })).rejects.toMatchObject(
      {
        code: 'WRONG_SIGNER',
      },
    );
    expect(send).not.toHaveBeenCalled();
    expect(query).not.toHaveBeenCalled();
  });
  it('preserves an unknown send failure and never automatically resends', async () => {
    const { c, send, signer, query } = fixture();
    const failure = Object.assign(new Error('unknown broadcast result'), {
      txhash: 'AB'.repeat(32),
    });
    send.mockRejectedValue(failure);
    await expect(c.depositAssetToSpot(signer, { assetId: '1', quantums: '1' })).rejects.toBe(
      failure,
    );
    expect(send).toHaveBeenCalledTimes(1);
    expect(query).toHaveBeenCalledTimes(1);
  });
});
