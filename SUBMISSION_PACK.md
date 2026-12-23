# CipherPayroll-BNB — HackQuest Submission Pack (Zama Track)

- **Hackathon:** BNB Privacy Hackathon (`https://hackquest.io/en/hackathons/BNB-Privacy-Hackathon`)
- **Track:** Zama — Confidential Onchain Finance ($10,000 cUSDT across up to 5 winners)
- **Deadline:** January 15, 2027 23:59 UTC (January 16, 2027 00:59 CET)
- **Builder / Team Name:** `NullTrace Labs`
- **GitHub Account:** `infosnackandscratch-lab`
- **Distinctness Note:** Completely separate codebase, use case, and privacy stack (Zama FHEVM `euint64` confidential payroll) from `MixGuard-BNB` (Nym mixnet RPC privacy).

---

## Pre-Submission Checklist

1. **Publish GitHub Repo:** Push local repo to `https://github.com/infosnackandscratch-lab/cipherpayroll-bnb` and enable GitHub Pages on `main` / `docs/`.
2. **Deploy to BSC Testnet (1 command, $0 cost):**
   - Get free tBNB from the official BNB Chain Testnet Faucet (`https://www.bnbchain.org/en/testnet-faucet`) into a fresh testnet-only wallet.
   - Run: `DEPLOYER_PRIVATE_KEY=0x<testnet-key> npm run deploy:bscTestnet`
   - Record the deployed contract address & tx hash in `README.md` and `docs/index.html`.
3. **Publish X Thread (manual/approved — NOT posted automatically):** Use draft below and paste X post URL into HackQuest.
4. **Submit on HackQuest:**
   - **Project codebase:** `https://github.com/infosnackandscratch-lab/cipherpayroll-bnb`
   - **App website:** `https://infosnackandscratch-lab.github.io/cipherpayroll-bnb/`
   - **Video pitch:** `https://infosnackandscratch-lab.github.io/cipherpayroll-bnb/demo.html` (or upload `demo/cipherpayroll-bnb-demo.mp4`)
   - **X post:** *(paste published X thread URL)*

---

## Short Pitch (HackQuest Description)

**CipherPayroll-BNB** is a confidential onchain corporate payroll and treasury vault built on BNB Smart Chain with the Zama Protocol (FHEVM). Using `ZamaBscConfig` and `euint64` encrypted state, employers fund a private treasury, set encrypted salaries, execute branchless payroll cycles (`FHE.le` + `FHE.select`), and grant aggregate-only decryption rights to compliance auditors—without ever exposing individual salaries or corporate burn rates onchain.

---

## Draft X Thread (DO NOT AUTO-POST — Review & Post Manually)

**Tweet 1:**
Public blockchains break corporate payroll—nobody wants their salary or company burn rate readable on BSCScan.

Meet **CipherPayroll-BNB**, our Zama FHEVM confidential payroll & treasury vault built for the @BNBCHAIN Privacy Hackathon (@zama_fhe track).

Encrypted `euint64` salaries, branchless solvency guards, and aggregate-only auditor access.

**Tweet 2:**
How it works on BNB Smart Chain (`ZamaBscConfig`):
- Employer deposits encrypted cUSDC treasury via `externalEuint64` + ZK input proof
- Employee salaries & bonuses stay encrypted onchain
- `runPayrollCycle()` and `claimSalary()` use `FHE.le` + `FHE.select`—no balance-leaking reverts!

**Tweet 3:**
Granular Zama FHEVM ACL matrix:
- Employer: decrypts treasury, burn & salaries
- Employee: decrypts ONLY their own salary & claimable balance
- Compliance Auditor: decrypts aggregate treasury & burn ONLY (blocked from individual salaries)
- Public / BSCScan: 32-byte ciphertext handles only

Code & interactive ACL demo: https://infosnackandscratch-lab.github.io/cipherpayroll-bnb/
#BNBChain #Zama #FHEVM #Privacy
