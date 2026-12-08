// Tells the checkout page whether real payments are switched on (CHIP keys and database set up),
// which payment methods the buyer can pick (null if CHIP couldn't be asked: CHIP's page then offers
// them all), and the FPX banks for online banking.
import { isConfigured } from '../_lib/orders.js';
import { json } from '../_lib/http.js';
import { chipMethods, optionsFor, fpxBanks } from '../_lib/payment.js';

export async function onRequestGet({ env }) {
  const enabled = isConfigured(env);
  let methods = null;
  let banks = null;
  if (enabled) {
    try {
      methods = optionsFor(await chipMethods(env)).map(({ key, name, logos }) => ({ key, name, logos }));
      if (methods.some((m) => m.key === 'fpx')) banks = await fpxBanks();
    } catch (error) {
      console.error(error.message);
    }
  }
  return json({ enabled, testMode: env.CHIP_TEST_MODE === '1', methods, banks });
}
