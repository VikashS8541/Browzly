import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'

const SERIES = [
  { key: 'completed', name: 'Completed', color: 'rgb(var(--success))' },
  { key: 'failed', name: 'Failed', color: 'rgb(var(--danger))' },
  { key: 'other', name: 'Other', color: 'rgb(var(--muted) / 0.6)' },
]

/** Sessions per day. Loaded lazily so the charting library only downloads when there is data to plot. */
export default function TrendChart({ data }) {
  const total = data.reduce((n, d) => n + d.completed + d.failed + d.other, 0)
  return (
    <figure>
      <div className="h-56 w-full" role="img" aria-label={`Test sessions per day over the last ${data.length} days: ${total} in total`}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: -20 }}>
            <CartesianGrid vertical={false} stroke="rgb(var(--line) / 0.2)" />
            <XAxis dataKey="label" tickLine={false} axisLine={false} interval="preserveStartEnd" minTickGap={24} tick={{ fill: 'rgb(var(--muted))', fontSize: 12 }} />
            <YAxis allowDecimals={false} tickLine={false} axisLine={false} tick={{ fill: 'rgb(var(--muted))', fontSize: 12 }} />
            <Tooltip
              cursor={{ fill: 'rgb(var(--line) / 0.12)' }}
              contentStyle={{ background: 'rgb(var(--surface))', border: '1px solid rgb(var(--line) / 0.3)', borderRadius: 12, color: 'rgb(var(--fg))' }}
              labelStyle={{ color: 'rgb(var(--fg))' }}
            />
            {SERIES.map((s) => <Bar key={s.key} dataKey={s.key} name={s.name} stackId="sessions" fill={s.color} radius={[2, 2, 0, 0]} />)}
          </BarChart>
        </ResponsiveContainer>
      </div>
      <figcaption className="mt-2 flex flex-wrap gap-4 text-xs text-muted">
        {SERIES.map((s) => (
          <span key={s.key} className="inline-flex items-center gap-1.5">
            <span aria-hidden className="h-2.5 w-2.5 rounded-sm" style={{ background: s.color }} />{s.name}
          </span>
        ))}
      </figcaption>
    </figure>
  )
}
