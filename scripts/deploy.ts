import { network } from 'hardhat';

// Official Zama cUSDCMock on BNB Smart Chain Testnet (chainId 97)
// Source: https://docs.zama.org/protocol/addresses/testnet/apps
const BSC_TESTNET_CUSDC_MOCK = '0xbD875FBC6048461f703691793049Da082CeF9e78' as const;

async function main() {
  const connection = await network.connect();
  const { viem } = connection;
  const [deployer] = await viem.getWalletClients();
  const publicClient = await viem.getPublicClient();
  const chainId = await publicClient.getChainId();

  const settlementToken = (process.env.SETTLEMENT_TOKEN as `0x${string}` | undefined) ?? BSC_TESTNET_CUSDC_MOCK;

  console.log(`Deploying CipherPayrollBNB on chainId=${chainId} with deployer=${deployer.account.address}`);
  console.log(`Reference confidential settlement token: ${settlementToken}`);

  const payroll = await viem.deployContract('CipherPayrollBNB', [settlementToken]);
  console.log(`CipherPayrollBNB deployed at: ${payroll.address}`);
  console.log(`Confidential Protocol ID: ${await payroll.read.confidentialProtocolId()}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
