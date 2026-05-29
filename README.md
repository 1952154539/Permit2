# TokenBank Permit2

TokenBank 存款 DApp，集成 Uniswap Permit2 协议，支持通过链下签名完成存款，无需重复 Approve。

## Permit2 解决了什么问题？

### 传统 ERC20 存款流程（两笔交易）

```
1. approve(spender, amount)  →  需要 Gas，等待确认
2. deposit(amount)            →  需要 Gas，等待确认
```

每次存款都需要先授权再转账，两次 Gas 费，用户体验差。

### Permit2 方案（一次授权 + 多次签名存款）

```
1. approve(permit2, MAX)       →  一次性链上授权（只需一次）
2. 每次存款:
   a. 钱包 EIP-712 签名（免费，链下）
   b. depositWithPermit2()    →  一笔交易完成（包含验证和转账）
```

**优势：**
- 一次授权，永久使用（授权最大额度给 Permit2 合约）
- 后续每次存款只需一次链下签名 + 一笔交易
- 签名可设置过期时间（deadline），安全可控
- 支持无序 nonce（bitmap），允许并发签名

## 项目结构

```
Permit2/
├── contracts/                 # Solidity 合约（Foundry 项目）
│   ├── src/
│   │   ├── IPermit2.sol       # Permit2 接口定义
│   │   ├── MyToken.sol        # ERC20 测试代币
│   │   └── TokenBankPermit2.sol  # 支持 Permit2 的银行合约
│   ├── script/
│   │   └── DeployPermit2Local.s.sol  # 本地部署脚本
│   └── foundry.toml
├── frontend/                  # 前端（React + Vite + viem）
│   ├── src/
│   │   ├── abi/               # 合约 ABI
│   │   ├── hooks/
│   │   │   └── useTokenBank.js  # 核心 Hook（含 Permit2 逻辑）
│   │   └── components/
│   │       └── TokenBank.jsx    # UI 组件
│   └── package.json
└── README.md
```

## 合约继承 Permit2 的方式

### 1. 导入 IPermit2 接口

```solidity
import "./IPermit2.sol";
```

### 2. 在构造函数中接收 Permit2 地址

```solidity
contract TokenBankPermit2 is ReentrancyGuard {
    IPermit2 public immutable permit2;

    constructor(address _token, address _permit2) {
        permit2 = IPermit2(_permit2);
    }
}
```

### 3. 实现 depositWithPermit2

```solidity
function depositWithPermit2(
    IPermit2.PermitTransferFrom calldata permitTransfer,
    address owner,
    bytes calldata signature
) external nonReentrant {
    // 验证 token 匹配
    require(permitTransfer.permitted.token == address(token), "Invalid token");

    // 调用 Permit2 完成转账
    permit2.permitTransferFrom(permitTransfer, transferDetails, owner, signature);

    // 更新存款记录
    balances[owner] += permitTransfer.permitted.amount;
}
```

## 前端发起 Permit2 签名的流程

### 1. 一次性授权 Permit2 合约

```js
// 授权 Permit2 合约花费用户的代币（只需一次）
await walletClient.writeContract({
  address: TOKEN_ADDRESS,
  abi: MyTokenABI,
  functionName: 'approve',
  args: [PERMIT2_ADDRESS, 2n ** 256n - 1n], // 最大授权
})
```

### 2. EIP-712 签名 + 存款

```js
// 构造 Permit2 签名
const domain = {
  name: 'Permit2',
  chainId: chainId,
  verifyingContract: PERMIT2_ADDRESS,
}

const types = {
  PermitTransferFrom: [
    { name: 'permitted', type: 'TokenPermissions' },
    { name: 'spender', type: 'address' },
    { name: 'nonce', type: 'uint256' },
    { name: 'deadline', type: 'uint256' },
  ],
  TokenPermissions: [
    { name: 'token', type: 'address' },
    { name: 'amount', type: 'uint256' },
  ],
}

const message = {
  permitted: { token: TOKEN_ADDRESS, amount: amountWei },
  spender: TOKEN_BANK_ADDRESS,
  nonce: nonce,
  deadline: deadline,
}

// 使用钱包签名
const signature = await walletClient.signTypedData({
  domain, types, primaryType: 'PermitTransferFrom', message,
})

// 调用合约存款
await walletClient.writeContract({
  address: TOKEN_BANK_ADDRESS,
  abi: TokenBankABI,
  functionName: 'depositWithPermit2',
  args: [permitTransfer, account, signature],
})
```

## 本地开发与测试

### 环境要求

- [Foundry](https://book.getfoundry.sh/getting-started/installation) - Solidity 开发框架
- [Node.js](https://nodejs.org/) 18+ - 前端运行环境
- [MetaMask](https://metamask.io/) 或 OKX 钱包 - 浏览器钱包

### 1. 启动本地链

```bash
# 终端 1: 启动 Anvil
anvil
```

### 2. 部署合约

```bash
cd contracts

# 设置 Anvil 第一个账户的私钥
export PRIVATE_KEY=0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80

# 部署 Permit2 + MyToken + TokenBankPermit2
forge script script/DeployPermit2Local.s.sol --broadcast --rpc-url http://localhost:8545
```

部署后会输出三个合约地址，将其更新到前端配置。

### 3. 配置并启动前端

```bash
cd frontend

# 安装依赖
npm install

# 创建 .env 文件，填入部署输出的合约地址
cp .env.example .env
# 编辑 .env，更新 VITE_PERMIT2_ADDRESS, VITE_TOKEN_ADDRESS, VITE_TOKEN_BANK_ADDRESS

# 启动开发服务器
npm run dev
```

### 4. 使用流程

1. 浏览器打开 `http://localhost:5173`
2. 连接 MetaMask，切换到 Anvil 本地网络（Chain ID: 31337）
3. 在 MetaMask 中导入 Anvil 测试账户私钥获取测试代币
4. 首次使用：点击 **"一次性授权 Permit2 合约"**
5. 授权完成后，在 Permit2 区域输入金额，点击 **"签名并存款"**
6. 钱包弹出签名请求 → 确认签名 → 自动发送交易 → 完成存款

### 与传统方式对比

| 步骤 | 传统方式 | Permit2 方式 |
|------|----------|-------------|
| 首次设置 | - | 一次 Approve Permit2 |
| 每次存款 | Approve + Deposit（2 笔交易） | 签名 + Deposit（1 笔交易） |
| Gas 费 | 2 次 Gas | 1 次 Gas |
| 用户体验 | 需要等待两次确认 | 签名即时，只需一次确认 |

## 部署到 Sepolia 测试网

```bash
cd contracts

# 使用 Sepolia RPC 部署（Permit2 在 Sepolia 已部署，地址固定）
forge script script/DeployPermit2Local.s.sol --broadcast \
  --rpc-url <sepolia_rpc_url> \
  --account <keystore_name>
```

Sepolia 上 Permit2 官方地址: `0x000000000022D473030F116dDEE9F6B43aC78BA3`（Uniswap 官方部署）

## 技术栈

- **合约**: Solidity ^0.8.17, OpenZeppelin v4.9.5, Uniswap Permit2
- **前端**: React 18, Vite 5, viem 2, Tailwind CSS 3
- **开发工具**: Foundry (Forge)

## 参考资料

- [Uniswap Permit2 源码](https://github.com/Uniswap/permit2)
- [Permit2 官方文档](https://docs.uniswap.org/contracts/permit2/overview)
- [TokenBank 原始项目](https://github.com/1952154539/front-page)
- [TokenBank Permit2 参考实现](https://github.com/lbc-team/TokenBank/tree/tokenbank-permit2)
