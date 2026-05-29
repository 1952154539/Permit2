// SPDX-License-Identifier: MIT
pragma solidity ^0.8.17;

import "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import "@openzeppelin/contracts/security/ReentrancyGuard.sol";
import "./IPermit2.sol";

/**
 * @title TokenBankPermit2
 * @dev Token Bank with Permit2 support for gasless signature-based deposits
 *
 * Permit2 解决了什么问题？
 * =======================
 * 传统的 ERC20 存款流程需要两笔交易：
 *   1. approve() - 用户授权 TokenBank 合约花费代币
 *   2. deposit() - 用户调用存款
 * 这需要两次 Gas 费，用户体验差。
 *
 * Permit2 是 Uniswap 推出的授权管理合约，它允许用户通过链下签名来授权
 * 代币转账，然后由第三方（relayer 或合约）在链上执行转账。优势：
 *   - 一次授权，多次使用（批量授权）
 *   - 链下签名，无需 Gas
 *   - 签名可设置过期时间
 *   - 支持无序 nonce（bitmap），允许并发签名
 *
 * 在本合约中继承使用：
 *   1. 导入 IPermit2 接口
 *   2. 构造函数接收 Permit2 合约地址
 *   3. depositWithPermit2() 接收用户签名，调用 permit2.permitTransferFrom()
 */
contract TokenBankPermit2 is ReentrancyGuard {
    using SafeERC20 for IERC20;

    error ZeroAmount();
    error ZeroAddress();
    error InsufficientBalance();

    IERC20 public immutable token;
    IPermit2 public immutable permit2;
    mapping(address => uint256) public balances;
    uint256 public totalDeposits;

    event Deposit(address indexed user, uint256 amount);
    event Permit2Deposit(address indexed user, uint256 amount);
    event Withdraw(address indexed user, uint256 amount);

    constructor(address _token, address _permit2) {
        if (_token == address(0) || _permit2 == address(0)) revert ZeroAddress();
        token = IERC20(_token);
        permit2 = IPermit2(_permit2);
    }

    /**
     * @dev 传统存款（需要先 approve）
     */
    function deposit(uint256 amount) external nonReentrant {
        if (amount == 0) revert ZeroAmount();

        token.safeTransferFrom(msg.sender, address(this), amount);
        balances[msg.sender] += amount;
        totalDeposits += amount;

        emit Deposit(msg.sender, amount);
    }

    /**
     * @dev 使用 Permit2 签名的存款（无需单独 approve 交易）
     * @param permitTransfer 用户签名的 permit 数据
     * @param owner 代币所有者（签名者）
     * @param signature EIP-712 签名
     *
     * 工作流程：
     * 1. 用户在前端对 Permit2 的 PermitTransferFrom 消息进行链下签名
     * 2. 签名包含：token地址、金额、spender(本合约)、nonce、deadline
     * 3. 调用本函数，传入签名数据
     * 4. 合约调用 Permit2.permitTransferFrom() 验证签名并转账
     * 5. 更新存款记录
     */
    function depositWithPermit2(
        IPermit2.PermitTransferFrom calldata permitTransfer,
        address owner,
        bytes calldata signature
    ) external nonReentrant {
        if (permitTransfer.permitted.amount == 0) revert ZeroAmount();
        if (permitTransfer.permitted.token != address(token)) revert("Invalid token");

        IPermit2.SignatureTransferDetails memory transferDetails = IPermit2.SignatureTransferDetails({
            to: address(this),
            requestedAmount: permitTransfer.permitted.amount
        });

        permit2.permitTransferFrom(permitTransfer, transferDetails, owner, signature);

        balances[owner] += permitTransfer.permitted.amount;
        totalDeposits += permitTransfer.permitted.amount;

        emit Permit2Deposit(owner, permitTransfer.permitted.amount);
    }

    /**
     * @dev 取款
     */
    function withdraw(uint256 amount) external nonReentrant {
        if (amount == 0) revert ZeroAmount();
        if (balances[msg.sender] < amount) revert InsufficientBalance();

        balances[msg.sender] -= amount;
        totalDeposits -= amount;
        token.safeTransfer(msg.sender, amount);

        emit Withdraw(msg.sender, amount);
    }

    /**
     * @dev 查询用户余额
     */
    function balanceOf(address account) external view returns (uint256) {
        return balances[account];
    }
}
