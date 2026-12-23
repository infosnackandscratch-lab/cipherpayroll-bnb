import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { network } from 'hardhat';

// BSC Testnet official Zama cUSDCMock address (from docs.zama.org/protocol/addresses/testnet/apps)
const BSC_TESTNET_CUSDC_MOCK = '0xbD875FBC6048461f703691793049Da082CeF9e78' as const;

// 6-decimal stablecoin helper (e.g. 5_000 USDC => 5_000_000_000n)
const usdc = (whole: number): bigint => BigInt(whole) * 1_000_000n;

void describe('CipherPayrollBNB (Zama FHEVM Confidential Payroll)', async function () {
  const connection = await network.create();
  const { fhevm, viem } = connection;
  const [employer, alice, bob, auditor, outsider] = await viem.getWalletClients();

  async function deployPayroll() {
    return viem.deployContract('CipherPayrollBNB', [BSC_TESTNET_CUSDC_MOCK]);
  }

  async function enc64(value: bigint, contractAddress: `0x${string}`, userAddress: `0x${string}`) {
    return fhevm.helpers.encryptUint64({ value, contractAddress, userAddress });
  }

  async function dec64(euint64: `0x${string}`, contractAddress: `0x${string}`, userAddress: `0x${string}`) {
    return fhevm.helpers.decryptUint64({ euint64, contractAddress, userAddress });
  }

  void it('initializes with ZamaBscConfig, employer role, and encrypted zero aggregates', async function () {
    const payroll = await deployPayroll();

    assert.equal((await payroll.read.employer()).toLowerCase(), employer.account.address.toLowerCase());
    assert.equal((await payroll.read.settlementToken()).toLowerCase(), BSC_TESTNET_CUSDC_MOCK.toLowerCase());
    assert.equal(await payroll.read.payrollCycleCount(), 0);

    const clearTreasury = await dec64(await payroll.read.getTreasuryBalance(), payroll.address, employer.account.address);
    const clearDisbursed = await dec64(await payroll.read.getTotalDisbursed(), payroll.address, employer.account.address);
    assert.equal(clearTreasury, 0n);
    assert.equal(clearDisbursed, 0n);
  });

  void it('deposits encrypted treasury and enforces strict ACL isolation between employer and employees', async function () {
    const payroll = await deployPayroll();

    const deposit = await enc64(usdc(50_000), payroll.address, employer.account.address);
    await payroll.write.depositTreasury([deposit.externalEuint64, deposit.inputProof]);

    const aliceSalaryEnc = await enc64(usdc(6_500), payroll.address, employer.account.address);
    await payroll.write.registerEmployee([alice.account.address, aliceSalaryEnc.externalEuint64, aliceSalaryEnc.inputProof]);

    const bobSalaryEnc = await enc64(usdc(8_200), payroll.address, employer.account.address);
    await payroll.write.registerEmployee([bob.account.address, bobSalaryEnc.externalEuint64, bobSalaryEnc.inputProof]);

    // Employer decrypts treasury & both salaries
    assert.equal(await dec64(await payroll.read.getTreasuryBalance(), payroll.address, employer.account.address), usdc(50_000));
    assert.equal(await dec64(await payroll.read.getEmployeeSalary([alice.account.address]), payroll.address, employer.account.address), usdc(6_500));
    assert.equal(await dec64(await payroll.read.getEmployeeSalary([bob.account.address]), payroll.address, employer.account.address), usdc(8_200));

    // Alice decrypts her own salary; Bob decrypts his own salary
    assert.equal(await dec64(await payroll.read.getEmployeeSalary([alice.account.address]), payroll.address, alice.account.address), usdc(6_500));
    assert.equal(await dec64(await payroll.read.getEmployeeSalary([bob.account.address]), payroll.address, bob.account.address), usdc(8_200));

    // ACL isolation: Alice CANNOT decrypt Bob's salary or corporate treasury
    await assert.rejects(
      async () => dec64(await payroll.read.getEmployeeSalary([bob.account.address]), payroll.address, alice.account.address),
      /not authorized|permission|acl|allow/i
    );
    await assert.rejects(
      async () => dec64(await payroll.read.getTreasuryBalance(), payroll.address, alice.account.address),
      /not authorized|permission|acl|allow/i
    );
  });

  void it('executes encrypted payroll cycles and computes exact encrypted burn and balances', async function () {
    const payroll = await deployPayroll();

    const deposit = await enc64(usdc(25_000), payroll.address, employer.account.address);
    await payroll.write.depositTreasury([deposit.externalEuint64, deposit.inputProof]);

    const aliceSal = await enc64(usdc(5_000), payroll.address, employer.account.address);
    await payroll.write.registerEmployee([alice.account.address, aliceSal.externalEuint64, aliceSal.inputProof]);

    const bobSal = await enc64(usdc(7_000), payroll.address, employer.account.address);
    await payroll.write.registerEmployee([bob.account.address, bobSal.externalEuint64, bobSal.inputProof]);

    await payroll.write.runPayrollCycle();

    assert.equal(await payroll.read.payrollCycleCount(), 1);
    assert.equal(await dec64(await payroll.read.getTreasuryBalance(), payroll.address, employer.account.address), usdc(13_000));
    assert.equal(await dec64(await payroll.read.getLastCycleBurn(), payroll.address, employer.account.address), usdc(12_000));
    assert.equal(await dec64(await payroll.read.getTotalDisbursed(), payroll.address, employer.account.address), usdc(12_000));

    // Employees decrypt their own claimable pay
    assert.equal(await dec64(await payroll.read.getEmployeeClaimable([alice.account.address]), payroll.address, alice.account.address), usdc(5_000));
    assert.equal(await dec64(await payroll.read.getEmployeeClaimable([bob.account.address]), payroll.address, bob.account.address), usdc(7_000));
  });

  void it('uses branchless solvency protection when treasury is insufficient (no balance-leaking revert)', async function () {
    const payroll = await deployPayroll();

    // Deposit 6,000 USDC; Alice earns 5,000, Bob earns 7,000 -> Alice gets paid, Bob gets 0 without reverting
    const deposit = await enc64(usdc(6_000), payroll.address, employer.account.address);
    await payroll.write.depositTreasury([deposit.externalEuint64, deposit.inputProof]);

    const aliceSal = await enc64(usdc(5_000), payroll.address, employer.account.address);
    await payroll.write.registerEmployee([alice.account.address, aliceSal.externalEuint64, aliceSal.inputProof]);

    const bobSal = await enc64(usdc(7_000), payroll.address, employer.account.address);
    await payroll.write.registerEmployee([bob.account.address, bobSal.externalEuint64, bobSal.inputProof]);

    await payroll.write.runPayrollCycle();

    assert.equal(await dec64(await payroll.read.getTreasuryBalance(), payroll.address, employer.account.address), usdc(1_000));
    assert.equal(await dec64(await payroll.read.getEmployeeClaimable([alice.account.address]), payroll.address, alice.account.address), usdc(5_000));
    assert.equal(await dec64(await payroll.read.getEmployeeClaimable([bob.account.address]), payroll.address, bob.account.address), 0n);
  });

  void it('supports partial claims, branchless overdraft guard, full claims, bonuses, and deactivation', async function () {
    const payroll = await deployPayroll();

    const deposit = await enc64(usdc(20_000), payroll.address, employer.account.address);
    await payroll.write.depositTreasury([deposit.externalEuint64, deposit.inputProof]);

    const aliceSal = await enc64(usdc(4_000), payroll.address, employer.account.address);
    await payroll.write.registerEmployee([alice.account.address, aliceSal.externalEuint64, aliceSal.inputProof]);

    await payroll.write.runPayrollCycle();

    // Employer pays a confidential 1,500 bonus -> Alice claimable = 5,500
    const bonus = await enc64(usdc(1_500), payroll.address, employer.account.address);
    await payroll.write.payConfidentialBonus([alice.account.address, bonus.externalEuint64, bonus.inputProof]);
    assert.equal(await dec64(await payroll.read.getEmployeeClaimable([alice.account.address]), payroll.address, alice.account.address), usdc(5_500));

    // Alice tries to claim 9,999 (overdraft) -> branchlessly transfers 0, no revert!
    const overdraft = await enc64(usdc(9_999), payroll.address, alice.account.address);
    await payroll.write.claimSalary([overdraft.externalEuint64, overdraft.inputProof], { account: alice.account });
    assert.equal(await dec64(await payroll.read.getEmployeeClaimable([alice.account.address]), payroll.address, alice.account.address), usdc(5_500));
    assert.equal(await dec64(await payroll.read.getEmployeeTotalPaid([alice.account.address]), payroll.address, alice.account.address), 0n);

    // Alice claims 2,000 partial -> claimable = 3,500, totalPaid = 2,000
    const partial = await enc64(usdc(2_000), payroll.address, alice.account.address);
    await payroll.write.claimSalary([partial.externalEuint64, partial.inputProof], { account: alice.account });
    assert.equal(await dec64(await payroll.read.getEmployeeClaimable([alice.account.address]), payroll.address, alice.account.address), usdc(3_500));
    assert.equal(await dec64(await payroll.read.getEmployeeTotalPaid([alice.account.address]), payroll.address, alice.account.address), usdc(2_000));

    // Employer deactivates Alice -> she skips future cycles, yet can still claimFullSalary() for earned 3,500
    await payroll.write.deactivateEmployee([alice.account.address]);
    await payroll.write.runPayrollCycle();
    assert.equal(await dec64(await payroll.read.getLastCycleBurn(), payroll.address, employer.account.address), 0n);

    await payroll.write.claimFullSalary({ account: alice.account });
    assert.equal(await dec64(await payroll.read.getEmployeeClaimable([alice.account.address]), payroll.address, alice.account.address), 0n);
    assert.equal(await dec64(await payroll.read.getEmployeeTotalPaid([alice.account.address]), payroll.address, alice.account.address), usdc(5_500));
  });

  void it('grants selective aggregate-only auditor disclosure without exposing individual salaries', async function () {
    const payroll = await deployPayroll();

    const deposit = await enc64(usdc(30_000), payroll.address, employer.account.address);
    await payroll.write.depositTreasury([deposit.externalEuint64, deposit.inputProof]);

    const aliceSal = await enc64(usdc(6_000), payroll.address, employer.account.address);
    await payroll.write.registerEmployee([alice.account.address, aliceSal.externalEuint64, aliceSal.inputProof]);

    const bobSal = await enc64(usdc(9_000), payroll.address, employer.account.address);
    await payroll.write.registerEmployee([bob.account.address, bobSal.externalEuint64, bobSal.inputProof]);

    await payroll.write.runPayrollCycle();

    // Before auditor is set, auditor cannot decrypt treasury
    await assert.rejects(
      async () => dec64(await payroll.read.getTreasuryBalance(), payroll.address, auditor.account.address),
      /not authorized|permission|acl|allow/i
    );

    // Employer grants aggregate-only auditor access
    await payroll.write.setAuditor([auditor.account.address]);

    assert.equal(await dec64(await payroll.read.getTreasuryBalance(), payroll.address, auditor.account.address), usdc(15_000));
    assert.equal(await dec64(await payroll.read.getLastCycleBurn(), payroll.address, auditor.account.address), usdc(15_000));
    assert.equal(await dec64(await payroll.read.getTotalDisbursed(), payroll.address, auditor.account.address), usdc(15_000));

    // Auditor STILL CANNOT decrypt Alice's or Bob's individual salaries!
    await assert.rejects(
      async () => dec64(await payroll.read.getEmployeeSalary([alice.account.address]), payroll.address, auditor.account.address),
      /not authorized|permission|acl|allow/i
    );
    await assert.rejects(
      async () => dec64(await payroll.read.getEmployeeSalary([bob.account.address]), payroll.address, auditor.account.address),
      /not authorized|permission|acl|allow/i
    );
  });

  void it('enforces employer-only access control and salary updates', async function () {
    const payroll = await deployPayroll();

    const fakeDep = await enc64(usdc(1_000), payroll.address, outsider.account.address);
    await assert.rejects(
      () => payroll.write.depositTreasury([fakeDep.externalEuint64, fakeDep.inputProof], { account: outsider.account }),
      /OnlyEmployer/
    );

    await assert.rejects(
      () => payroll.write.runPayrollCycle({ account: outsider.account }),
      /OnlyEmployer/
    );

    // Employer registers Alice at 4,000 then updates to 5,250
    const s1 = await enc64(usdc(4_000), payroll.address, employer.account.address);
    await payroll.write.registerEmployee([alice.account.address, s1.externalEuint64, s1.inputProof]);
    assert.equal(await dec64(await payroll.read.getEmployeeSalary([alice.account.address]), payroll.address, alice.account.address), usdc(4_000));

    const s2 = await enc64(usdc(5_250), payroll.address, employer.account.address);
    await payroll.write.updateEmployeeSalary([alice.account.address, s2.externalEuint64, s2.inputProof]);
    assert.equal(await dec64(await payroll.read.getEmployeeSalary([alice.account.address]), payroll.address, alice.account.address), usdc(5_250));
  });
});
