import { Tendermint37Client } from '@cosmjs/tendermint-rpc';
import { TendermintClient } from '../../src/clients/modules/tendermintClient';

const hash =
  'BA7816BF8F01CFEA414140DE5DAE2223B00361A396177A9CB410FF61F20015AD';

describe('synchronous broadcast recovery', () => {
  const tx = Uint8Array.from([97, 98, 99]);
  const broadcastTxSync = jest.fn();
  const client = new TendermintClient(
    { broadcastTxSync } as unknown as Tendermint37Client,
    { broadcastTimeoutMs: 100, broadcastPollIntervalMs: 1 },
  );

  beforeEach(() => broadcastTxSync.mockReset());

  it('retains the original signed transaction hash when the response is lost', async () => {
    broadcastTxSync.mockRejectedValueOnce(new Error('connection closed'));
    await expect(client.broadcastTransactionSync(tx)).rejects.toMatchObject({ txhash: hash });
    expect(broadcastTxSync).toHaveBeenCalledTimes(1);
  });

  it('preserves a definitive CheckTx rejection', async () => {
    broadcastTxSync.mockResolvedValueOnce({ code: 13, log: 'insufficient fee' });
    await expect(client.broadcastTransactionSync(tx)).rejects.toThrow('insufficient fee');
  });

  it('returns the normal successful response', async () => {
    const response = { code: 0, hash: tx };
    broadcastTxSync.mockResolvedValueOnce(response);
    await expect(client.broadcastTransactionSync(tx)).resolves.toBe(response);
  });
});
