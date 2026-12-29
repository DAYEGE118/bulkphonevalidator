import { BulkPhoneValidatorClient } from '../packages/node-sdk/index.js';

const client = new BulkPhoneValidatorClient({
  apiKey: process.env.BPV_API_KEY
});

async function main() {
  const health = await client.health();
  console.log('Gateway health:', health);

  if (!process.env.BPV_API_KEY) {
    console.log('Set BPV_API_KEY=bpv_test_... to run authenticated lookup examples.');
    return;
  }

  const result = await client.validatePhone('(415) 858-6273', { defaultCountry: 'US' });
  console.log('Lookup result:', result);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
