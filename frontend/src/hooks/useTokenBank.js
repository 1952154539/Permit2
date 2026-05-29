import { useState, useEffect, useCallback, useMemo, useRef } from 'react'
import { createPublicClient, createWalletClient, custom, http, parseUnits, formatUnits } from 'viem'
import { sepolia, hardhat } from 'viem/chains'

import TokenBankABI from '../abi/TokenBank.json'
import MyTokenABI from '../abi/MyToken.json'
import Permit2ABI from '../abi/Permit2.json'

// ========== CONFIGURE THESE ADDRESSES ==========
const TOKEN_BANK_ADDRESS = import.meta.env.VITE_TOKEN_BANK_ADDRESS || '0xe7f1725E7734CE288F8367e1Bb143E90bb3F0512'
const TOKEN_ADDRESS = import.meta.env.VITE_TOKEN_ADDRESS || '0x5FbDB2315678afecb367f032d93F642f64180aa3'
const PERMIT2_ADDRESS = import.meta.env.VITE_PERMIT2_ADDRESS || '0x000000000022D473030F116dDEE9F6B43aC78BA3'
const RPC_URL = import.meta.env.VITE_RPC_URL || 'http://localhost:8545'
// ==============================================

const isLocalhost = RPC_URL.includes('localhost') || RPC_URL.includes('127.0.0.1')

// Permit2 EIP-712 domain name
const PERMIT2_DOMAIN_NAME = 'Permit2'

// Permit2 EIP-712 type definitions
const PERMIT2_TYPES = {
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

export default function useTokenBank(account) {
  const [tokenBalance, setTokenBalance] = useState(0n)
  const [depositedBalance, setDepositedBalance] = useState(0n)
  const [totalDeposits, setTotalDeposits] = useState(0n)
  const [tokenSymbol, setTokenSymbol] = useState('')
  const [tokenDecimals, setTokenDecimals] = useState(18)
  const [loading, setLoading] = useState(false)
  const [txHash, setTxHash] = useState('')
  const [error, setError] = useState('')
  const [allowance, setAllowance] = useState(0n)
  const [permit2Allowance, setPermit2Allowance] = useState(0n)
  const [chainId, setChainId] = useState(null)
  const fetchRef = useRef(null)

  const publicClient = useMemo(
    () =>
      createPublicClient({
        chain: isLocalhost ? hardhat : sepolia,
        transport: http(RPC_URL),
      }),
    [],
  )

  const walletClient = useMemo(
    () =>
      account
        ? createWalletClient({
            chain: isLocalhost ? hardhat : sepolia,
            account,
            transport: custom(window.ethereum),
          })
        : null,
    [account],
  )

  // Get chain ID
  useEffect(() => {
    if (!window.ethereum) return
    window.ethereum.request({ method: 'eth_chainId' }).then((id) => {
      setChainId(Number(id))
    })
    const handleChainChanged = (id) => setChainId(Number(id))
    window.ethereum.on('chainChanged', handleChainChanged)
    return () => {
      window.ethereum.removeListener('chainChanged', handleChainChanged)
    }
  }, [])

  const fetchBalances = useCallback(async () => {
    if (!account) return
    try {
      const [bal, dep, total, symbol, decimals, allow, p2allow] = await Promise.all([
        publicClient.readContract({
          address: TOKEN_ADDRESS,
          abi: MyTokenABI,
          functionName: 'balanceOf',
          args: [account],
          blockTag: 'latest',
        }),
        publicClient.readContract({
          address: TOKEN_BANK_ADDRESS,
          abi: TokenBankABI,
          functionName: 'balances',
          args: [account],
          blockTag: 'latest',
        }),
        publicClient.readContract({
          address: TOKEN_BANK_ADDRESS,
          abi: TokenBankABI,
          functionName: 'totalDeposits',
          blockTag: 'latest',
        }),
        publicClient.readContract({
          address: TOKEN_ADDRESS,
          abi: MyTokenABI,
          functionName: 'symbol',
          blockTag: 'latest',
        }),
        publicClient.readContract({
          address: TOKEN_ADDRESS,
          abi: MyTokenABI,
          functionName: 'decimals',
          blockTag: 'latest',
        }),
        publicClient.readContract({
          address: TOKEN_ADDRESS,
          abi: MyTokenABI,
          functionName: 'allowance',
          args: [account, TOKEN_BANK_ADDRESS],
          blockTag: 'latest',
        }),
        publicClient.readContract({
          address: TOKEN_ADDRESS,
          abi: MyTokenABI,
          functionName: 'allowance',
          args: [account, PERMIT2_ADDRESS],
          blockTag: 'latest',
        }),
      ])
      setTokenBalance(bal)
      setDepositedBalance(dep)
      setTotalDeposits(total)
      setTokenSymbol(symbol)
      setTokenDecimals(Number(decimals))
      setAllowance(allow)
      setPermit2Allowance(p2allow)
      setError('')
    } catch (err) {
      console.error('fetchBalances error:', err)
      setError('读取链上数据失败: ' + err.message)
    }
  }, [account, publicClient])

  useEffect(() => {
    fetchRef.current = fetchBalances
  }, [fetchBalances])

  useEffect(() => {
    fetchBalances()
  }, [fetchBalances])

  const executeWrite = useCallback(
    async (writeFn) => {
      if (!walletClient) return
      setLoading(true)
      setError('')
      setTxHash('')
      try {
        const hash = await writeFn(walletClient)
        setTxHash(hash)
        await publicClient.waitForTransactionReceipt({ hash })
        await fetchRef.current()
      } catch (err) {
        const msg = err.message || ''
        if (msg.includes('User rejected') || msg.includes('User denied')) {
          setError('用户取消了交易')
        } else {
          setError(msg)
        }
      } finally {
        setLoading(false)
      }
    },
    [walletClient, publicClient],
  )

  /**
   * 一次性授权 Permit2 合约（允许 Permit2 花费用户的代币）
   * 这是使用 Permit2 的前提条件
   */
  const approvePermit2 = useCallback(async () => {
    await executeWrite((wc) =>
      wc.writeContract({
        address: TOKEN_ADDRESS,
        abi: MyTokenABI,
        functionName: 'approve',
        args: [PERMIT2_ADDRESS, 2n ** 256n - 1n], // Max approval
      }),
    )
  }, [executeWrite])

  const approve = useCallback(
    async (amount) => {
      const amountWei = parseUnits(amount, tokenDecimals)
      await executeWrite((wc) =>
        wc.writeContract({
          address: TOKEN_ADDRESS,
          abi: MyTokenABI,
          functionName: 'approve',
          args: [TOKEN_BANK_ADDRESS, amountWei],
        }),
      )
    },
    [tokenDecimals, executeWrite],
  )

  const deposit = useCallback(
    async (amount) => {
      const amountWei = parseUnits(amount, tokenDecimals)
      await executeWrite((wc) =>
        wc.writeContract({
          address: TOKEN_BANK_ADDRESS,
          abi: TokenBankABI,
          functionName: 'deposit',
          args: [amountWei],
        }),
      )
    },
    [tokenDecimals, executeWrite],
  )

  /**
   * 使用 Permit2 签名进行存款
   *
   * 流程：
   * 1. 用户在前端对 Permit2 消息进行 EIP-712 签名
   * 2. 签名完成后，调用合约 depositWithPermit2，传入签名
   * 3. 合约验证签名并通过 Permit2 完成转账
   *
   * 优势：无需单独 approve 交易，签名免费
   */
  const depositWithPermit2 = useCallback(
    async (amount) => {
      if (!walletClient || !account || !chainId) return

      setLoading(true)
      setError('')
      setTxHash('')

      try {
        const amountWei = parseUnits(amount, tokenDecimals)
        const deadline = BigInt(Math.floor(Date.now() / 1000) + 3600) // 1 hour
        const nonce = BigInt(Math.floor(Math.random() * 1e12)) // Random nonce

        // 1. 构造 EIP-712 Permit2 签名
        const domain = {
          name: PERMIT2_DOMAIN_NAME,
          chainId: chainId,
          verifyingContract: PERMIT2_ADDRESS,
        }

        const message = {
          permitted: {
            token: TOKEN_ADDRESS,
            amount: amountWei,
          },
          spender: TOKEN_BANK_ADDRESS,
          nonce: nonce,
          deadline: deadline,
        }

        // 2. 使用钱包进行 EIP-712 签名
        const signature = await walletClient.signTypedData({
          domain,
          types: PERMIT2_TYPES,
          primaryType: 'PermitTransferFrom',
          message,
        })

        // 3. 构造 PermitTransferFrom 参数
        const permitTransfer = {
          permitted: {
            token: TOKEN_ADDRESS,
            amount: amountWei,
          },
          nonce: nonce,
          deadline: deadline,
        }

        // 4. 调用合约的 depositWithPermit2
        const hash = await walletClient.writeContract({
          address: TOKEN_BANK_ADDRESS,
          abi: TokenBankABI,
          functionName: 'depositWithPermit2',
          args: [permitTransfer, account, signature],
        })

        setTxHash(hash)
        await publicClient.waitForTransactionReceipt({ hash })
        await fetchRef.current()
      } catch (err) {
        const msg = err.message || ''
        if (msg.includes('User rejected') || msg.includes('User denied')) {
          setError('用户取消了签名/交易')
        } else {
          setError(msg)
        }
      } finally {
        setLoading(false)
      }
    },
    [walletClient, account, chainId, publicClient, tokenDecimals],
  )

  const withdraw = useCallback(
    async (amount) => {
      const amountWei = parseUnits(amount, tokenDecimals)
      await executeWrite((wc) =>
        wc.writeContract({
          address: TOKEN_BANK_ADDRESS,
          abi: TokenBankABI,
          functionName: 'withdraw',
          args: [amountWei],
        }),
      )
    },
    [tokenDecimals, executeWrite],
  )

  const withdrawAll = useCallback(async () => {
    await executeWrite((wc) =>
      wc.writeContract({
        address: TOKEN_BANK_ADDRESS,
        abi: TokenBankABI,
        functionName: 'withdrawAll',
      }),
    )
  }, [executeWrite])

  const formatBalance = useCallback(
    (wei) => formatUnits(wei, tokenDecimals),
    [tokenDecimals],
  )

  return {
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
  }
}
