import { writeFileSync, mkdirSync } from 'node:fs';
import { network } from 'hardhat';

const BSC_TESTNET_CUSDC_MOCK = '0xbD875FBC6048461f703691793049Da082CeF9e78' as const;
const usdc = (whole: number): bigint => BigInt(whole) * 1_000_000n;

async function main() {
  const connection = await network.create();
  const { fhevm, viem } = connection;
  const [employer, alice, bob, auditor] = await viem.getWalletClients();

  const payroll = await viem.deployContract('CipherPayrollBNB', [BSC_TESTNET_CUSDC_MOCK]);

  const enc = (val: bigint, user: `0x${string}`) =>
    fhevm.helpers.encryptUint64({ value: val, contractAddress: payroll.address, userAddress: user });
  const dec = (handle: `0x${string}`, user: `0x${string}`) =>
    fhevm.helpers.decryptUint64({ euint64: handle, contractAddress: payroll.address, userAddress: user });

  // Step 1: Deposit 50,000 cUSDC
  const dep = await enc(usdc(50_000), employer.account.address);
  await payroll.write.depositTreasury([dep.externalEuint64, dep.inputProof]);

  // Step 2: Register Alice (6,500 cUSDC) and Bob (8,200 cUSDC)
  const salA = await enc(usdc(6_500), employer.account.address);
  await payroll.write.registerEmployee([alice.account.address, salA.externalEuint64, salA.inputProof]);
  const salB = await enc(usdc(8_200), employer.account.address);
  await payroll.write.registerEmployee([bob.account.address, salB.externalEuint64, salB.inputProof]);

  // Step 3: Run Cycle #1 + Confidential Bonus (1,500 cUSDC to Alice)
  await payroll.write.runPayrollCycle();
  const bonusA = await enc(usdc(1_500), employer.account.address);
  await payroll.write.payConfidentialBonus([alice.account.address, bonusA.externalEuint64, bonusA.inputProof]);

  // Step 4: Alice claims 3,000 cUSDC partial
  const claimA = await enc(usdc(3_000), alice.account.address);
  await payroll.write.claimSalary([claimA.externalEuint64, claimA.inputProof], { account: alice.account });

  // Step 5: Grant aggregate-only auditor access
  await payroll.write.setAuditor([auditor.account.address]);

  const handles = {
    treasuryBalance: await payroll.read.getTreasuryBalance(),
    lastCycleBurn: await payroll.read.getLastCycleBurn(),
    totalDisbursed: await payroll.read.getTotalDisbursed(),
    aliceSalary: await payroll.read.getEmployeeSalary([alice.account.address]),
    aliceClaimable: await payroll.read.getEmployeeClaimable([alice.account.address]),
    aliceTotalPaid: await payroll.read.getEmployeeTotalPaid([alice.account.address]),
    bobSalary: await payroll.read.getEmployeeSalary([bob.account.address]),
    bobClaimable: await payroll.read.getEmployeeClaimable([bob.account.address]),
  };

  const canDecrypt = async (handle: `0x${string}`, user: `0x${string}`) => {
    try {
      const v = await dec(handle, user);
      return { allowed: true, clearUsdc: Number(v) / 1e6 };
    } catch {
      return { allowed: false, clearUsdc: null };
    }
  };

  const trace = {
    generatedAt: new Date().toISOString(),
    environment: 'Hardhat 3 local FHEVM mock (chainId 31337) with @fhevm/solidity ^0.14.9 & @fhevm/hardhat-plugin-v3 ^0.14.1',
    contractAddressLocal: payroll.address,
    settlementTokenBscTestnet: BSC_TESTNET_CUSDC_MOCK,
    actors: {
      employer: employer.account.address,
      alice: alice.account.address,
      bob: bob.account.address,
      auditor: auditor.account.address,
    },
    ciphertextHandles: handles,
    aclMatrix: {
      employer: {
        treasuryBalance: await canDecrypt(handles.treasuryBalance, employer.account.address),
        lastCycleBurn: await canDecrypt(handles.lastCycleBurn, employer.account.address),
        totalDisbursed: await canDecrypt(handles.totalDisbursed, employer.account.address),
        aliceSalary: await canDecrypt(handles.aliceSalary, employer.account.address),
        bobSalary: await canDecrypt(handles.bobSalary, employer.account.address),
      },
      alice: {
        treasuryBalance: await canDecrypt(handles.treasuryBalance, alice.account.address),
        aliceSalary: await canDecrypt(handles.aliceSalary, alice.account.address),
        aliceClaimable: await canDecrypt(handles.aliceClaimable, alice.account.address),
        aliceTotalPaid: await canDecrypt(handles.aliceTotalPaid, alice.account.address),
        bobSalary: await canDecrypt(handles.bobSalary, alice.account.address),
      },
      bob: {
        treasuryBalance: await canDecrypt(handles.treasuryBalance, bob.account.address),
        aliceSalary: await canDecrypt(handles.aliceSalary, bob.account.address),
        bobSalary: await canDecrypt(handles.bobSalary, bob.account.address),
        bobClaimable: await canDecrypt(handles.bobClaimable, bob.account.address),
      },
      auditor: {
        treasuryBalance: await canDecrypt(handles.treasuryBalance, auditor.account.address),
        lastCycleBurn: await canDecrypt(handles.lastCycleBurn, auditor.account.address),
        totalDisbursed: await canDecrypt(handles.totalDisbursed, auditor.account.address),
        aliceSalary: await canDecrypt(handles.aliceSalary, auditor.account.address),
        bobSalary: await canDecrypt(handles.bobSalary, auditor.account.address),
      },
    },
  };

  mkdirSync('docs', { recursive: true });
  writeFileSync('docs/trace.json', JSON.stringify(trace, null, 2) + '\n');
  console.log('Wrote docs/trace.json successfully');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
