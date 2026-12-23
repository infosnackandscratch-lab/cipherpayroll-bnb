# CipherPayroll-BNB

**Confidential Onchain Corporate Payroll & Treasury Vault on BNB Smart Chain powered by Zama FHEVM.**

Built by **NullTrace Labs** for the **BNB Privacy Hackathon — Zama Track ($10,000 cUSDT)**.

- **Live Demo & ACL Inspector (GitHub Pages):** `https://infosnackandscratch-lab.github.io/cipherpayroll-bnb/`
- **Demo Video Player:** `https://infosnackandscratch-lab.github.io/cipherpayroll-bnb/demo.html`

---

## Why Confidentiality Is Essential Here

Public blockchains break corporate payroll: if an organization pays salaries in plain ERC-20 tokens on BNB Chain, every competitor, coworker, and onchain analyst can read:
- Exact individual salaries and performance bonuses
- Corporate treasury runway and monthly burn rate
- Employee withdrawal habits and net compensation

**CipherPayroll-BNB** solves this using **Zama Fully Homomorphic Encryption (FHEVM)** via `@fhevm/solidity@^0.14.9` and `ZamaBscConfig`. Every monetary amount stays encrypted as an `euint64` ciphertext handle onchain while smart contract logic executes payroll cycles, bonuses, solvency checks, and claims homomorphically.

---

## Confidentiality Design (What Stays Encrypted & Who Can Decrypt)

| State Field | Onchain Type | Employer | Employee (Self) | Other Employees | Compliance Auditor | Public / BSCScan |
| --- | --- | :---: | :---: | :---: | :---: | :---: |
| Corporate Treasury Balance | `euint64` | Decrypt | Denied | Denied | **Decrypt** | Handle only |
| Last Cycle Payroll Burn | `euint64` | Decrypt | Denied | Denied | **Decrypt** | Handle only |
| Cumulative Disbursed | `euint64` | Decrypt | Denied | Denied | **Decrypt** | Handle only |
| Employee Per-Cycle Salary | `euint64` | Decrypt | **Decrypt** | Denied | **Denied** | Handle only |
| Employee Claimable Pay | `euint64` | Decrypt | **Decrypt** | Denied | **Denied** | Handle only |
| Employee Cumulative Claimed | `euint64` | Decrypt | **Decrypt** | Denied | **Denied** | Handle only |

### Key FHE Security Properties
1. **ZK-Verified Encrypted Inputs:** All deposits, salaries, bonuses, and partial claims arrive as `externalEuint64` + `bytes calldata inputProof`, verified via `FHE.fromExternal()`.
2. **Branchless Solvency & Overdraft Guards:** Payroll disbursement (`runPayrollCycle`, `payConfidentialBonus`) and employee claims (`claimSalary`) use `FHE.le()` + `FHE.select()` so insufficient funds silently evaluate to `0` instead of reverting—eliminating revert-based balance oracles.
3. **Zero-Leakage Events:** Contract events emit only actor addresses, cycle numbers, and timestamps—never plaintext amounts.
4. **Selective Aggregate-Only Auditor Disclosure:** `setAuditor(address)` grants FHE ACL permission exclusively on aggregate treasury/burn handles while keeping individual employee salaries strictly private. *(Note: per Zama FHEVM ACL semantics, revoking an auditor via `setAuditor(address(0))` prevents grants on all newly computed ciphertext handles; historical handles previously permitted remain bound to their original ACL entries.)*

---

## BNB Smart Chain Testnet Zama Protocol Addresses

`CipherPayrollBNB` inherits `ZamaBscConfig` (`@fhevm/solidity/config/ZamaConfig.sol`), supporting **BSC Mainnet (56)**, **BSC Testnet (97)**, and **local FHEVM Hardhat (31337)**:

| Contract | BSC Testnet Address |
| --- | --- |
| `cUSDCMock` (Settlement Reference) | `0xbD875FBC6048461f703691793049Da082CeF9e78` |
| `Wrappers Registry` | `0x84c5B9669b1BA109D31096c64AFEF1473Ac4Db43` |
| `BNB_FHEVM_EXECUTOR` | `0x24f6bBCd97E2FE90E43cb9C32B89A9828d8Ece08` |
| `BNB_ACL_HOST` | `0x9Adac873Ae2f737AF011f0778305Cff0B220ac36` |
| `BNB_INPUT_VERIFIER` | `0xDd378841F0125656b97818d9d371e1027Df4c424` |
| `BNB_KMS_VERIFIER` | `0x1F7CAD0c05fDED5F988683AdfDB4F242b310cdcB` |

---

## Quickstart & Verification

Requires **Node.js >= 22.23.4** and npm.

```bash
npm install
npm run build
npm test
npm run trace
```

### Verified Test Suite (Local FHEVM Mock, chainId 31337)
All **7/7** tests pass on Hardhat 3 + `@fhevm/hardhat-plugin-v3@^0.14.1`:
- `ZamaBscConfig` initialization & encrypted zero aggregates
- Encrypted treasury deposit & strict cross-employee ACL isolation
- Multi-employee confidential payroll cycle execution
- Branchless insufficient-treasury solvency protection (no balance-leaking revert)
- Confidential bonuses, partial claims, branchless overdraft guard, full claim, and deactivation
- Selective aggregate-only compliance auditor disclosure
- Employer-only access control & encrypted salary updates

### Deploy to BNB Smart Chain Testnet (chainId 97)
Fund a fresh testnet-only deployer address with free tBNB from the official BNB Chain Testnet Faucet, then run:

```bash
DEPLOYER_PRIVATE_KEY=0x<your-testnet-private-key> npm run deploy:bscTestnet
```

---

## Project Structure

```text
contracts/CipherPayrollBNB.sol   # Core Zama FHEVM confidential payroll contract (ZamaBscConfig)
test/CipherPayrollBNB.ts         # 7-test Hardhat 3 + @fhevm/hardhat-plugin-v3 suite
scripts/deploy.ts                # BSC Testnet (97) & local (31337) deployment script
scripts/demo-trace.ts            # Generates real 32-byte ciphertext handles -> docs/trace.json
docs/index.html                  # Interactive FHE ACL Inspector & dashboard (GitHub Pages)
docs/demo.html                   # Standalone HTML5 H.264 demo video player
demo/cipherpayroll-bnb-demo.mp4  # 1280x720 H.264 walkthrough video (mirrored in docs/)
```

---

## License

MIT — NullTrace Labs
