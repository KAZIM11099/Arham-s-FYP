import { useCallback, useEffect, useState } from 'react'
import AnimatedMoney from '../components/AnimatedMoney'
import Alert from '../components/Alert'
import Button from '../components/Button'
import EmptyState from '../components/EmptyState'
import Input from '../components/Input'
import Pagination from '../components/Pagination'
import { SkeletonRow } from '../components/Skeleton'
import { useAuth } from '../context/useAuth'
import * as walletService from '../services/wallet'
import { formatDate, formatMoney } from '../utils/format'

const PAGE_LIMIT = 10
const quickAmounts = [500, 1000, 5000]

function Wallet() {
  const { refreshUser } = useAuth()
  const [balance, setBalance] = useState(null)
  const [topUps, setTopUps] = useState([])
  const [page, setPage] = useState(1)
  const [totalPages, setTotalPages] = useState(0)
  const [loading, setLoading] = useState(true)
  const [submitting, setSubmitting] = useState(false)
  const [amount, setAmount] = useState('')
  const [pageError, setPageError] = useState('')
  const [amountError, setAmountError] = useState('')
  const [alert, setAlert] = useState(null)

  useEffect(() => {
    let active = true
    Promise.all([
      walletService.balance(),
      walletService.topUps({ page, limit: PAGE_LIMIT }),
    ])
      .then(([walletData, history]) => {
        if (!active) return
        setPageError('')
        setBalance(walletData.walletBalance)
        setTopUps(history.topUps)
        setTotalPages(history.pagination.totalPages)
      })
      .catch((error) => {
        if (active) setPageError(error.message)
      })
      .finally(() => {
        if (active) setLoading(false)
      })

    return () => {
      active = false
    }
  }, [page])

  const loadWalletData = useCallback(async (currentPage) => {
    try {
      const [walletData, history] = await Promise.all([
        walletService.balance(),
        walletService.topUps({ page: currentPage, limit: PAGE_LIMIT }),
      ])
      setPageError('')
      setBalance(walletData.walletBalance)
      setTopUps(history.topUps)
      setTotalPages(history.pagination.totalPages)
    } catch (error) {
      setPageError(error.message)
    } finally {
      setLoading(false)
    }
  }, [])

  function changePage(nextPage) {
    setLoading(true)
    setPageError('')
    setPage(nextPage)
  }

  async function handleSubmit(event) {
    event.preventDefault()
    const value = Number(amount)
    if (!Number.isFinite(value) || value < 100 || value > 50000) {
      setAmountError('Choose an amount between 100 and 50,000.')
      return
    }

    setSubmitting(true)
    setAlert(null)
    setAmountError('')
    try {
      const result = await walletService.topUp(value)
      setBalance(result.walletBalance)
      setAmount('')
      setAlert({ type: 'success', message: 'Your wallet top-up was successful.' })
      try {
        await refreshUser()
      } catch (error) {
        setAlert({
          type: 'warning',
          message: `Top-up completed, but your account balance could not be refreshed: ${error.message}`,
        })
      }
      await loadWalletData(page)
    } catch (error) {
      setAlert({ type: 'error', message: error.message })
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="page">
      <header className="page-header">
        <div>
          <p className="page-kicker">Your wallet</p>
          <h1>Wallet</h1>
          <p>Manage your simulated balance and review wallet top-ups.</p>
        </div>
      </header>

      {pageError && <Alert type="error">{pageError}</Alert>}
      {!loading && balance !== null && (
        <section className="card wallet-balance-card">
          <div>
            <p>Available balance</p>
            <strong><AnimatedMoney amount={balance} /></strong>
          </div>
          <span className="wallet-balance-mark" aria-hidden="true">PKR</span>
        </section>
      )}

      <div className="two-column">
        <section className="card">
          <div className="card-heading">
            <div>
              <h2>Add funds</h2>
              <p>Top-ups add simulated money to your wallet.</p>
            </div>
          </div>
          {alert && <Alert type={alert.type}>{alert.message}</Alert>}
          <form className="form-grid" onSubmit={handleSubmit} noValidate>
            <Input
              id="topup-amount"
              label="Top-up amount (PKR)"
              type="number"
              min="100"
              max="50000"
              step="0.01"
              inputMode="decimal"
              placeholder="Enter an amount"
              value={amount}
              onChange={(event) => {
                setAmount(event.target.value)
                setAmountError('')
              }}
              error={amountError}
            />
            <div className="quick-amounts" aria-label="Quick top-up amounts">
              {quickAmounts.map((quickAmount) => (
                <button
                  className={`quick-amount ${amount === String(quickAmount) ? 'quick-amount-active' : ''}`}
                  key={quickAmount}
                  type="button"
                  aria-pressed={amount === String(quickAmount)}
                  onClick={() => {
                    setAmount(String(quickAmount))
                    setAmountError('')
                  }}
                >
                  {formatMoney(quickAmount)}
                </button>
              ))}
            </div>
            <div className="form-actions">
              <Button type="submit" disabled={submitting}>
                {submitting ? 'Adding funds…' : 'Top up wallet'}
              </Button>
            </div>
          </form>
        </section>

        <section className="card">
          <div className="card-heading">
            <div>
              <h2>Top-up history</h2>
              <p>Your most recent wallet additions.</p>
            </div>
          </div>
          {loading ? (
            <div className="topup-loading" role="status" aria-label="Loading wallet history">
              {[0, 1, 2].map((row) => <SkeletonRow key={row} avatar={false} />)}
            </div>
          ) : pageError ? null : topUps.length === 0 ? (
            <EmptyState title="No top-ups yet">
              Wallet additions will appear here after you add funds.
            </EmptyState>
          ) : (
            <>
              <div className="topup-list" aria-label="Top-up history">
                {topUps.map((topUp) => (
                  <div className="topup-row" key={topUp._id}>
                    <div>
                      <strong>{formatMoney(topUp.amount)}</strong>
                      <span>{formatDate(topUp.createdAt)}</span>
                    </div>
                    <span>Balance after {formatMoney(topUp.balanceAfter)}</span>
                  </div>
                ))}
              </div>
              <Pagination page={page} totalPages={totalPages} onPageChange={changePage} />
            </>
          )}
        </section>
      </div>
    </div>
  )
}

export default Wallet
