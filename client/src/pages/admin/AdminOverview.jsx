import { useCallback, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  Bar, BarChart, CartesianGrid, Cell, Legend, Line, LineChart, Pie, PieChart,
  ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts'
import { getCharts, getStats, listTransactions } from '../../services/admin'
import { formatDate, formatMoney } from '../../utils/format'
import {
  AdminLoadState, AdminPageHeader, AdminPanel, AdminStatus, PersonName, RiskMeter,
} from './shared'
import { useSocket } from '../../hooks/useSocket'

const decisionColors = ['#176b5b', '#a88a20', '#db853c', '#c64040']
const trustColors = {
  'Highly Trusted': '#218653',
  Trusted: '#8a9b28',
  Caution: '#d56b27',
  Risky: '#c64040',
}
const fraudLabels = {
  ato: 'Account Takeover',
  scam_receiver: 'Scam Receiver',
  collusion: 'Collusion',
  unknown: 'Unknown',
}

function StatCard({ label, value, note, tone }) {
  return (
    <article className={`admin-stat-card ${tone || ''}`}>
      <span>{label}</span>
      <strong>{value}</strong>
      {note && <small>{note}</small>}
    </article>
  )
}

function AdminOverview() {
  const [data, setData] = useState({ stats: null, charts: null, attention: [] })
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const refreshTimer = useRef(null)

  const refreshDashboard = useCallback(async () => {
    try {
      const [stats, charts, transactions] = await Promise.all([
        getStats(),
        getCharts({ days: 14 }),
        listTransactions({ status: 'on_hold', limit: 100 }),
      ])
      const oldest = [...transactions.items]
        .sort((left, right) => new Date(left.createdAt) - new Date(right.createdAt))
        .slice(0, 5)
      setData({ stats, charts, attention: oldest })
      setError('')
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setLoading(false)
    }
  }, [])

  const scheduleRefresh = useCallback(() => {
    window.clearTimeout(refreshTimer.current)
    refreshTimer.current = window.setTimeout(refreshDashboard, 1000)
  }, [refreshDashboard])

  useEffect(() => {
    const initialTimer = window.setTimeout(refreshDashboard, 0)
    const timer = window.setInterval(refreshDashboard, 30000)
    return () => {
      window.clearTimeout(initialTimer)
      window.clearTimeout(refreshTimer.current)
      window.clearInterval(timer)
    }
  }, [refreshDashboard])

  useSocket('admin:flagged', scheduleRefresh)
  useSocket('admin:complaint', scheduleRefresh)
  useSocket('admin:transaction-updated', scheduleRefresh)

  const stats = data.stats || {
    users: { total: 0, active: 0, suspended: 0 },
    transactions: { total: 0, completed: 0, onHold: 0, blocked: 0 },
    fraudRate: 0,
    totalVolume: 0,
    pendingComplaints: 0,
    flaggedReviews: 0,
  }
  const charts = data.charts || {
    perDay: [],
    decisions: {},
    trustLevels: {},
    flagsByFraudType: {},
  }
  const decisions = Object.entries(charts.decisions).map(([name, value]) => ({ name, value }))
  const trustLevels = Object.entries(charts.trustLevels).map(([name, value]) => ({ name, value }))
  const flags = Object.entries(charts.flagsByFraudType).map(([name, value]) => ({
    name: fraudLabels[name] || name,
    value,
  }))

  return (
    <div className="admin-page">
      <AdminPageHeader
        eyebrow="Overview"
        title="Trust & Safety dashboard"
        description="A live snapshot of platform activity, risk decisions, and cases needing attention."
      />
      <AdminLoadState loading={loading} error={error} empty={!data.stats} emptyTitle="Dashboard unavailable">
        <div className="admin-stat-grid">
          <StatCard label="Users" value={stats.users.total.toLocaleString()} note={`${stats.users.active} active · ${stats.users.suspended} suspended`} />
          <StatCard label="Transactions" value={stats.transactions.total.toLocaleString()} note={`${stats.transactions.completed} completed`} />
          <StatCard label="Flagged" value={(stats.transactions.onHold + stats.transactions.blocked).toLocaleString()} note="Currently on hold or blocked" tone="orange" />
          <StatCard label="Fraud rate" value={`${stats.fraudRate.toFixed(1)}%`} note="Includes admin-decided holds" tone="red" />
          <StatCard label="Completed volume" value={formatMoney(stats.totalVolume)} />
          <StatCard label="Pending complaints" value={stats.pendingComplaints} note="Awaiting review" tone="orange" />
          <StatCard label="Flagged reviews" value={stats.flaggedReviews} note="Visible to the admin team" />
        </div>

        <div className="admin-chart-grid">
          <AdminPanel title="Daily payment activity">
            <div className="admin-chart">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={charts.perDay}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} />
                  <XAxis dataKey="date" tick={{ fontSize: 10 }} tickFormatter={(value) => value.slice(5)} />
                  <YAxis allowDecimals={false} width={30} />
                  <Tooltip />
                  <Legend />
                  <Line type="monotone" dataKey="completed" name="Completed" stroke="#176b5b" strokeWidth={2} dot={false} />
                  <Line type="monotone" dataKey="flagged" name="On hold / blocked" stroke="#c64040" strokeWidth={2} dot={false} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </AdminPanel>
          <AdminPanel title="Fraud decisions">
            <div className="admin-chart admin-chart-compact">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie data={decisions} dataKey="value" nameKey="name" innerRadius={55} outerRadius={88} paddingAngle={3}>
                    {decisions.map((entry, index) => <Cell key={entry.name} fill={decisionColors[index]} />)}
                  </Pie>
                  <Tooltip />
                  <Legend />
                </PieChart>
              </ResponsiveContainer>
            </div>
          </AdminPanel>
          <AdminPanel title="Trust levels">
            <div className="admin-chart">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={trustLevels}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} />
                  <XAxis dataKey="name" tick={{ fontSize: 10 }} />
                  <YAxis allowDecimals={false} />
                  <Tooltip />
                  <Bar dataKey="value" name="Users" radius={[5, 5, 0, 0]}>
                    {trustLevels.map((entry) => <Cell key={entry.name} fill={trustColors[entry.name]} />)}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </AdminPanel>
          <AdminPanel title="Flags by fraud type">
            <div className="admin-chart">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={flags} layout="vertical">
                  <CartesianGrid strokeDasharray="3 3" horizontal={false} />
                  <XAxis type="number" allowDecimals={false} />
                  <YAxis type="category" dataKey="name" width={142} tick={{ fontSize: 10 }} />
                  <Tooltip />
                  <Bar dataKey="value" name="Transactions" fill="#466f89" radius={[0, 5, 5, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </AdminPanel>
        </div>

        <AdminPanel title="Needs attention · oldest held Transactions">
          {!data.attention.length ? (
            <p className="admin-panel-empty">No Transactions are waiting on admin review.</p>
          ) : (
            <div className="admin-attention-list">
              {data.attention.map((transaction) => (
                <Link className="admin-attention-row" key={transaction._id} to={`/admin/transactions/${transaction._id}`}>
                  <span><strong><PersonName person={transaction.senderId} /></strong><small>to <PersonName person={transaction.receiverId} /></small></span>
                  <RiskMeter value={transaction.riskScore} />
                  <strong>{formatMoney(transaction.amount)}</strong>
                  <small>{formatDate(transaction.createdAt)}</small>
                  <AdminStatus status={transaction.status} />
                </Link>
              ))}
            </div>
          )}
        </AdminPanel>
      </AdminLoadState>
    </div>
  )
}

export default AdminOverview
