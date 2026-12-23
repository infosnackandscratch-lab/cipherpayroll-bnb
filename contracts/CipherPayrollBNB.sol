// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import { FHE, ebool, euint64, externalEuint64 } from "@fhevm/solidity/lib/FHE.sol";
import { ZamaBscConfig } from "@fhevm/solidity/config/ZamaConfig.sol";

/// @title CipherPayrollBNB
/// @author NullTrace Labs
/// @notice Confidential onchain corporate payroll and treasury vault on BNB Smart Chain using Zama FHEVM.
/// @dev All monetary amounts (treasury balance, per-employee salaries, bonuses, claimable balances,
///      cumulative payouts, and aggregate payroll burn) are stored and computed as encrypted euint64 handles
///      (6-decimal confidential stablecoin units, compatible with cUSDCMock on BSC Testnet).
///      Conditional payouts and claims use branchless FHE.select() so insufficient balances never leak via reverts.
contract CipherPayrollBNB is ZamaBscConfig {
    struct EmployeeRecord {
        bool registered;
        bool active;
        uint64 registeredAt;
        uint32 cyclesPaid;
        euint64 encryptedSalary;
        euint64 encryptedClaimable;
        euint64 encryptedTotalPaid;
    }

    address public immutable employer;
    address public auditor;
    address public immutable settlementToken;

    uint32 public payrollCycleCount;
    address[] private _employeeList;
    mapping(address => EmployeeRecord) private _employees;

    euint64 private _treasuryBalance;
    euint64 private _totalDisbursed;
    euint64 private _lastCycleBurn;

    error OnlyEmployer();
    error InvalidAddress();
    error EmployeeAlreadyRegistered();
    error EmployeeNotRegistered();
    error EmployeeNotActive();

    event TreasuryDeposited(address indexed employer, uint256 timestamp);
    event EmployeeRegistered(address indexed employee, uint256 timestamp);
    event EmployeeSalaryUpdated(address indexed employee, uint256 timestamp);
    event EmployeeDeactivated(address indexed employee, uint256 timestamp);
    event PayrollCycleExecuted(uint32 indexed cycleNumber, uint256 activeEmployees, uint256 timestamp);
    event ConfidentialBonusPaid(address indexed employee, uint256 timestamp);
    event SalaryClaimed(address indexed employee, uint256 timestamp);
    event AuditorUpdated(address indexed previousAuditor, address indexed newAuditor, uint256 timestamp);

    modifier onlyEmployer() {
        if (msg.sender != employer) revert OnlyEmployer();
        _;
    }

    /// @param _settlementToken Reference confidential token address (e.g. BSC Testnet cUSDCMock 0xbD875FBC6048461f703691793049Da082CeF9e78)
    constructor(address _settlementToken) {
        employer = msg.sender;
        settlementToken = _settlementToken;

        _treasuryBalance = FHE.asEuint64(0);
        _totalDisbursed = FHE.asEuint64(0);
        _lastCycleBurn = FHE.asEuint64(0);

        _grantAggregatePermissions();
    }

    /// @notice Deposit confidential stablecoin units into the corporate payroll treasury.
    function depositTreasury(externalEuint64 encryptedAmount, bytes calldata inputProof) external onlyEmployer {
        euint64 amount = FHE.fromExternal(encryptedAmount, inputProof);
        _treasuryBalance = FHE.add(_treasuryBalance, amount);
        _grantTreasuryPermissions();
        emit TreasuryDeposited(msg.sender, block.timestamp);
    }

    /// @notice Register a new employee with an encrypted per-cycle salary.
    function registerEmployee(
        address employee,
        externalEuint64 encryptedSalary,
        bytes calldata inputProof
    ) external onlyEmployer {
        if (employee == address(0) || employee == employer) revert InvalidAddress();
        if (_employees[employee].registered) revert EmployeeAlreadyRegistered();

        euint64 salary = FHE.fromExternal(encryptedSalary, inputProof);
        euint64 zero = FHE.asEuint64(0);

        _employees[employee] = EmployeeRecord({
            registered: true,
            active: true,
            registeredAt: uint64(block.timestamp),
            cyclesPaid: 0,
            encryptedSalary: salary,
            encryptedClaimable: zero,
            encryptedTotalPaid: zero
        });
        _employeeList.push(employee);

        _grantEmployeePermissions(employee);
        emit EmployeeRegistered(employee, block.timestamp);
    }

    /// @notice Update an existing active employee's encrypted per-cycle salary.
    function updateEmployeeSalary(
        address employee,
        externalEuint64 newEncryptedSalary,
        bytes calldata inputProof
    ) external onlyEmployer {
        EmployeeRecord storage rec = _employees[employee];
        if (!rec.registered) revert EmployeeNotRegistered();
        if (!rec.active) revert EmployeeNotActive();

        rec.encryptedSalary = FHE.fromExternal(newEncryptedSalary, inputProof);
        FHE.allowThis(rec.encryptedSalary);
        FHE.allow(rec.encryptedSalary, employer);
        FHE.allow(rec.encryptedSalary, employee);

        emit EmployeeSalaryUpdated(employee, block.timestamp);
    }

    /// @notice Deactivate an employee from future payroll cycles while preserving accrued claimable pay.
    function deactivateEmployee(address employee) external onlyEmployer {
        EmployeeRecord storage rec = _employees[employee];
        if (!rec.registered) revert EmployeeNotRegistered();
        if (!rec.active) revert EmployeeNotActive();

        rec.active = false;
        emit EmployeeDeactivated(employee, block.timestamp);
    }

    /// @notice Execute one confidential payroll cycle across all active employees.
    /// @dev Uses branchless FHE.le + FHE.select so insufficient treasury silently disburses 0 without reverting or leaking balances.
    function runPayrollCycle() external onlyEmployer {
        uint256 len = _employeeList.length;
        uint256 activeCount = 0;
        euint64 cycleBurn = FHE.asEuint64(0);
        euint64 zero = FHE.asEuint64(0);

        for (uint256 i = 0; i < len; i++) {
            address empAddr = _employeeList[i];
            EmployeeRecord storage rec = _employees[empAddr];
            if (!rec.active) continue;

            activeCount++;
            ebool canPay = FHE.le(rec.encryptedSalary, _treasuryBalance);
            euint64 payout = FHE.select(canPay, rec.encryptedSalary, zero);

            _treasuryBalance = FHE.sub(_treasuryBalance, payout);
            rec.encryptedClaimable = FHE.add(rec.encryptedClaimable, payout);
            cycleBurn = FHE.add(cycleBurn, payout);
            rec.cyclesPaid += 1;

            FHE.allowThis(rec.encryptedClaimable);
            FHE.allow(rec.encryptedClaimable, employer);
            FHE.allow(rec.encryptedClaimable, empAddr);
        }

        _lastCycleBurn = cycleBurn;
        _totalDisbursed = FHE.add(_totalDisbursed, cycleBurn);
        payrollCycleCount += 1;

        _grantAggregatePermissions();
        emit PayrollCycleExecuted(payrollCycleCount, activeCount, block.timestamp);
    }

    /// @notice Award an off-cycle confidential bonus to an active employee with branchless solvency protection.
    function payConfidentialBonus(
        address employee,
        externalEuint64 encryptedBonus,
        bytes calldata inputProof
    ) external onlyEmployer {
        EmployeeRecord storage rec = _employees[employee];
        if (!rec.registered) revert EmployeeNotRegistered();
        if (!rec.active) revert EmployeeNotActive();

        euint64 bonus = FHE.fromExternal(encryptedBonus, inputProof);
        ebool canPay = FHE.le(bonus, _treasuryBalance);
        euint64 payout = FHE.select(canPay, bonus, FHE.asEuint64(0));

        _treasuryBalance = FHE.sub(_treasuryBalance, payout);
        rec.encryptedClaimable = FHE.add(rec.encryptedClaimable, payout);
        _totalDisbursed = FHE.add(_totalDisbursed, payout);

        FHE.allowThis(rec.encryptedClaimable);
        FHE.allow(rec.encryptedClaimable, employer);
        FHE.allow(rec.encryptedClaimable, employee);
        _grantAggregatePermissions();

        emit ConfidentialBonusPaid(employee, block.timestamp);
    }

    /// @notice Employee claims an encrypted amount from their accrued confidential balance.
    /// @dev Branchless FHE.select prevents overdraft reverts that would act as a balance oracle.
    function claimSalary(externalEuint64 encryptedAmount, bytes calldata inputProof) external {
        EmployeeRecord storage rec = _employees[msg.sender];
        if (!rec.registered) revert EmployeeNotRegistered();

        euint64 requested = FHE.fromExternal(encryptedAmount, inputProof);
        ebool canClaim = FHE.le(requested, rec.encryptedClaimable);
        euint64 actualClaim = FHE.select(canClaim, requested, FHE.asEuint64(0));

        rec.encryptedClaimable = FHE.sub(rec.encryptedClaimable, actualClaim);
        rec.encryptedTotalPaid = FHE.add(rec.encryptedTotalPaid, actualClaim);

        FHE.allowThis(rec.encryptedClaimable);
        FHE.allow(rec.encryptedClaimable, employer);
        FHE.allow(rec.encryptedClaimable, msg.sender);

        FHE.allowThis(rec.encryptedTotalPaid);
        FHE.allow(rec.encryptedTotalPaid, employer);
        FHE.allow(rec.encryptedTotalPaid, msg.sender);

        emit SalaryClaimed(msg.sender, block.timestamp);
    }

    /// @notice One-click encrypted full claim of all accrued claimable salary.
    function claimFullSalary() external {
        EmployeeRecord storage rec = _employees[msg.sender];
        if (!rec.registered) revert EmployeeNotRegistered();

        euint64 fullAmount = rec.encryptedClaimable;
        rec.encryptedClaimable = FHE.asEuint64(0);
        rec.encryptedTotalPaid = FHE.add(rec.encryptedTotalPaid, fullAmount);

        FHE.allowThis(rec.encryptedClaimable);
        FHE.allow(rec.encryptedClaimable, employer);
        FHE.allow(rec.encryptedClaimable, msg.sender);

        FHE.allowThis(rec.encryptedTotalPaid);
        FHE.allow(rec.encryptedTotalPaid, employer);
        FHE.allow(rec.encryptedTotalPaid, msg.sender);

        emit SalaryClaimed(msg.sender, block.timestamp);
    }

    /// @notice Set or clear a compliance auditor with aggregate-only decryption rights (never individual salaries).
    function setAuditor(address newAuditor) external onlyEmployer {
        address prev = auditor;
        auditor = newAuditor;
        if (newAuditor != address(0)) {
            _grantAggregatePermissions();
        }
        emit AuditorUpdated(prev, newAuditor, block.timestamp);
    }

    // -------------------------------------------------------------------------
    // Encrypted Handle Views (decryption is strictly gated by FHEVM ACL)
    // -------------------------------------------------------------------------

    function getTreasuryBalance() external view returns (euint64) {
        return _treasuryBalance;
    }

    function getTotalDisbursed() external view returns (euint64) {
        return _totalDisbursed;
    }

    function getLastCycleBurn() external view returns (euint64) {
        return _lastCycleBurn;
    }

    function getEmployeeSalary(address employee) external view returns (euint64) {
        if (!_employees[employee].registered) revert EmployeeNotRegistered();
        return _employees[employee].encryptedSalary;
    }

    function getEmployeeClaimable(address employee) external view returns (euint64) {
        if (!_employees[employee].registered) revert EmployeeNotRegistered();
        return _employees[employee].encryptedClaimable;
    }

    function getEmployeeTotalPaid(address employee) external view returns (euint64) {
        if (!_employees[employee].registered) revert EmployeeNotRegistered();
        return _employees[employee].encryptedTotalPaid;
    }

    function getEmployeeMeta(
        address employee
    ) external view returns (bool registered, bool active, uint64 registeredAt, uint32 cyclesPaid) {
        EmployeeRecord storage rec = _employees[employee];
        return (rec.registered, rec.active, rec.registeredAt, rec.cyclesPaid);
    }

    function getEmployeeCount() external view returns (uint256) {
        return _employeeList.length;
    }

    function getEmployeeAt(uint256 index) external view returns (address) {
        return _employeeList[index];
    }

    // -------------------------------------------------------------------------
    // Internal ACL Helpers
    // -------------------------------------------------------------------------

    function _grantTreasuryPermissions() internal {
        FHE.allowThis(_treasuryBalance);
        FHE.allow(_treasuryBalance, employer);
        if (auditor != address(0)) {
            FHE.allow(_treasuryBalance, auditor);
        }
    }

    function _grantAggregatePermissions() internal {
        _grantTreasuryPermissions();

        FHE.allowThis(_totalDisbursed);
        FHE.allow(_totalDisbursed, employer);

        FHE.allowThis(_lastCycleBurn);
        FHE.allow(_lastCycleBurn, employer);

        if (auditor != address(0)) {
            FHE.allow(_totalDisbursed, auditor);
            FHE.allow(_lastCycleBurn, auditor);
        }
    }

    function _grantEmployeePermissions(address employee) internal {
        EmployeeRecord storage rec = _employees[employee];

        FHE.allowThis(rec.encryptedSalary);
        FHE.allow(rec.encryptedSalary, employer);
        FHE.allow(rec.encryptedSalary, employee);

        FHE.allowThis(rec.encryptedClaimable);
        FHE.allow(rec.encryptedClaimable, employer);
        FHE.allow(rec.encryptedClaimable, employee);

        FHE.allowThis(rec.encryptedTotalPaid);
        FHE.allow(rec.encryptedTotalPaid, employer);
        FHE.allow(rec.encryptedTotalPaid, employee);
    }
}
