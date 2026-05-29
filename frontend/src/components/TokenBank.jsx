import { useState, useMemo } from 'react'
import { parseUnits } from 'viem'

export default function TokenBank({ bank }) {
  const [amount, setAmount] = useState('')
  const [permit2Amount, setPermit2Amount] = useState('')
  const [tab, setTab] = useState('deposit')

  const {
    tokenBalance,
    depositedBalance,
    totalDeposits,
    tokenSymbol,
    tokenDecimals,
    allowance,
    permit2Allowance,
    loading,
    txHash,
    error,
    approve,
    approvePermit2,
    deposit,
    depositWithPermit2,
    withdraw,
    withdrawAll,
    fetchBalances,
    formatBalance,
  } = bank

  const amountWei = useMemo(() => {
    if (!amount || parseFloat(amount) <= 0) return 0n
    try {
      return parseUnits(amount, tokenDecimals)
    } catch {
      return 0n
    }
  }, [amount, tokenDecimals])

  const permit2AmountWei = useMemo(() => {
    if (!permit2Amount || parseFloat(permit2Amount) <= 0) return 0n
    try {
      return parseUnits(permit2Amount, tokenDecimals)
    } catch {
      return 0n
    }
  }, [permit2Amount, tokenDecimals])

  const needApproval = tab === 'deposit' && amountWei > 0n && allowance < amountWei
  const hasPermit2Setup = permit2Allowance > 0n

  const handleApprove = async () => {
    if (amountWei <= 0n) return
    await approve(amount)
  }

  const handleDeposit = async () => {
    if (amountWei <= 0n) return
    await deposit(amount)
    setAmount('')
  }

  const handlePermit2Deposit = async () => {
    if (permit2AmountWei <= 0n) return
    await depositWithPermit2(permit2Amount)
    setPermit2Amount('')
  }

  const handleWithdraw = async () => {
    if (amountWei <= 0n) return
    await withdraw(amount)
    setAmount('')
  }

  const handleWithdrawAll = async () => {
    if (depositedBalance <= 0n) return
    await withdrawAll()
  }

  return (
    <div className="w-full max-w-lg mx-auto space-y-6">
      {/* Balances */}
      <div className="grid grid-cols-2 gap-4">
        <div className="bg-gray-800/50 rounded-xl p-4 border border-gray-700/50">
          <div className="text-gray-400 text-sm mb-1">钱包余额</div>
          <div className="text-2xl font-bold text-white">
            {formatBalance(tokenBalance)} <span className="text-sm text-gray-400">{tokenSymbol}</span>
          </div>
        </div>
        <div className="bg-gray-800/50 rounded-xl p-4 border border-gray-700/50">
          <div className="text-gray-400 text-sm mb-1">存款余额</div>
          <div className="text-2xl font-bold text-green-400">
            {formatBalance(depositedBalance)} <span className="text-sm text-gray-400">{tokenSymbol}</span>
          </div>
        </div>
      </div>

      {/* Total deposits */}
      <div className="bg-gray-800/30 rounded-lg p-3 text-center border border-gray-700/30">
        <span className="text-gray-500 text-sm">Bank 总存款: </span>
        <span className="text-white font-medium">
          {formatBalance(totalDeposits)} {tokenSymbol}
        </span>
      </div>

      {/* Permit2 Section - Setup or Deposit */}
      {!hasPermit2Setup ? (
        <div className="bg-gradient-to-r from-indigo-900/40 to-purple-900/40 rounded-xl p-5 border-2 border-indigo-500/50">
          <div className="flex items-start justify-between mb-3">
            <div>
              <h3 className="text-lg font-semibold text-white">Permit2 免Gas存款</h3>
              <p className="text-gray-400 text-sm mt-1">
                通过 Permit2 签名授权，无需单独 Approve 交易即可存款
              </p>
            </div>
            <span className="px-2 py-1 bg-indigo-600 text-white text-xs rounded-full">Permit2</span>
          </div>
          <p className="text-yellow-400 text-xs mb-3">
            首次使用需要一次性授权 Permit2 合约（后续无需再次授权）
          </p>
          <button
            onClick={approvePermit2}
            disabled={loading}
            className="w-full py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:bg-gray-700 disabled:text-gray-500 text-white font-medium transition-colors text-sm"
          >
            {loading ? '授权中...' : '一次性授权 Permit2 合约'}
          </button>
          <div className="text-xs text-gray-500 mt-2 bg-gray-900/50 p-2 rounded">
            Permit2 是 Uniswap 推出的授权管理协议。只需一次链上授权，之后所有存款都通过链下签名完成，无需重复 Approve。
          </div>
        </div>
      ) : (
        <div className="bg-gradient-to-r from-indigo-900/40 to-purple-900/40 rounded-xl p-5 border-2 border-indigo-500/50">
          <div className="flex items-start justify-between mb-3">
            <div>
              <h3 className="text-lg font-semibold text-white">Permit2 签名存款</h3>
              <p className="text-gray-400 text-sm mt-1">
                链下签名 + 一笔交易完成存款，无需 Approve
              </p>
            </div>
            <span className="px-2 py-1 bg-green-600 text-white text-xs rounded-full">已授权</span>
          </div>
          <div className="space-y-3">
            <input
              type="number"
              min="0"
              step="any"
              value={permit2Amount}
              onChange={(e) => setPermit2Amount(e.target.value)}
              placeholder="输入存款金额（签名即可存款）"
              className="w-full px-4 py-3 bg-gray-800 border border-indigo-500/50 rounded-lg text-white placeholder-gray-500 focus:outline-none focus:border-indigo-500 transition-colors"
              disabled={loading}
            />
            <p className="text-gray-500 text-xs">
              钱包余额: {formatBalance(tokenBalance)} {tokenSymbol}
            </p>
            <button
              onClick={handlePermit2Deposit}
              disabled={loading || permit2AmountWei <= 0n || permit2AmountWei > tokenBalance}
              className="w-full py-3 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:bg-gray-700 disabled:text-gray-500 text-white font-medium transition-colors"
            >
              {loading ? '处理中...' : '签名并存款 (Permit2)'}
            </button>
            <div className="text-xs text-gray-500 mt-2 bg-gray-900/50 p-2 rounded">
              点击后钱包会弹出签名请求，签名完成后自动发送交易。一次签名对应一次存款，无需提前 Approve。
            </div>
          </div>
        </div>
      )}

      {/* Tabs */}
      <div className="flex bg-gray-800 rounded-lg p-1">
        <button
          onClick={() => { setTab('deposit'); setAmount('') }}
          className={`flex-1 py-2 rounded-md text-sm font-medium transition-colors ${
            tab === 'deposit' ? 'bg-blue-600 text-white' : 'text-gray-400 hover:text-white'
          }`}
        >
          传统存款
        </button>
        <button
          onClick={() => { setTab('withdraw'); setAmount('') }}
          className={`flex-1 py-2 rounded-md text-sm font-medium transition-colors ${
            tab === 'withdraw' ? 'bg-blue-600 text-white' : 'text-gray-400 hover:text-white'
          }`}
        >
          取款
        </button>
      </div>

      {/* Input */}
      <div className="space-y-3">
        <div>
          <input
            type="number"
            min="0"
            step="any"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            placeholder={tab === 'deposit' ? '输入存款金额' : '输入取款金额'}
            className="w-full px-4 py-3 bg-gray-800 border border-gray-700 rounded-lg text-white placeholder-gray-500 focus:outline-none focus:border-blue-500 transition-colors"
            disabled={loading}
          />
          {tab === 'deposit' && (
            <p className="text-gray-500 text-xs mt-1">
              钱包余额: {formatBalance(tokenBalance)} {tokenSymbol}
            </p>
          )}
          {tab === 'withdraw' && (
            <p className="text-gray-500 text-xs mt-1">
              可提取: {formatBalance(depositedBalance)} {tokenSymbol}
            </p>
          )}
        </div>

        {/* Action buttons */}
        {tab === 'deposit' && (
          <div className="flex gap-2">
            {needApproval && (
              <button
                onClick={handleApprove}
                disabled={loading || amountWei <= 0n}
                className="flex-1 py-3 rounded-lg bg-yellow-600 hover:bg-yellow-700 disabled:bg-gray-700 disabled:text-gray-500 text-white font-medium transition-colors"
              >
                {loading ? '处理中...' : '1. 授权'}
              </button>
            )}
            <button
              onClick={handleDeposit}
              disabled={loading || amountWei <= 0n || needApproval}
              className="flex-1 py-3 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:bg-gray-700 disabled:text-gray-500 text-white font-medium transition-colors"
            >
              {loading ? '处理中...' : needApproval ? '2. 存款' : '存款'}
            </button>
          </div>
        )}

        {tab === 'withdraw' && (
          <div className="space-y-2">
            <button
              onClick={handleWithdraw}
              disabled={loading || amountWei <= 0n || amountWei > depositedBalance}
              className="w-full py-3 rounded-lg bg-red-600 hover:bg-red-700 disabled:bg-gray-700 disabled:text-gray-500 text-white font-medium transition-colors"
            >
              {loading ? '处理中...' : '取款'}
            </button>
            <button
              onClick={handleWithdrawAll}
              disabled={loading || depositedBalance <= 0n}
              className="w-full py-2 rounded-lg text-gray-400 hover:text-white text-sm transition-colors"
            >
              全部取出 ({formatBalance(depositedBalance)} {tokenSymbol})
            </button>
          </div>
        )}
      </div>

      {/* Transaction link */}
      {txHash && (
        <div className="text-center text-sm">
          <span className="text-gray-400">交易已发送: </span>
          <a
            href={`https://sepolia.etherscan.io/tx/${txHash}`}
            target="_blank"
            rel="noopener noreferrer"
            className="text-blue-400 hover:text-blue-300 break-all font-mono"
          >
            {txHash.slice(0, 10)}...{txHash.slice(-8)}
          </a>
        </div>
      )}

      {/* Error */}
      {error && (
        <div className="bg-red-900/30 border border-red-700/50 rounded-lg p-3 text-red-400 text-sm">
          {error}
        </div>
      )}

      {/* Refresh */}
      <button
        onClick={fetchBalances}
        className="w-full py-2 text-gray-500 hover:text-gray-300 text-sm transition-colors"
      >
        刷新余额
      </button>
    </div>
  )
}
