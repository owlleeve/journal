import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Layout } from '@/components/Layout';
import { isFirebaseConfigured } from '@/lib/firebase';
import { listOwnerEntries } from '@/services/entries';
import { computeJournalInsights } from '@/utils/insights';
import { formatHourLabel } from '@/utils/text';

export function InsightsPage() {
  const [selectedYear, setSelectedYear] = useState<number | 'all'>('all');

  const { data: entries = [], isLoading } = useQuery({
    queryKey: ['owner-entries'],
    enabled: isFirebaseConfigured,
    queryFn: listOwnerEntries,
  });

  const insights = useMemo(
    () => computeJournalInsights(entries, selectedYear),
    [entries, selectedYear]
  );

  const maxMonthlyEntries = Math.max(1, ...insights.monthlyActivity.map((m) => m.entries));
  const maxHourlyCount = Math.max(1, ...insights.hourlyActivity.map((h) => h.count));

  // Build SVG donut segments for mood distribution
  const donutSegments = useMemo(() => {
    const radius = 54;
    const circumference = 2 * Math.PI * radius;
    let offset = 0;
    return insights.moodDistribution.map((mood) => {
      const length = (mood.percentage / 100) * circumference;
      const segment = {
        ...mood,
        dasharray: `${length} ${circumference - length}`,
        dashoffset: -offset,
      };
      offset += length;
      return segment;
    });
  }, [insights.moodDistribution]);

  return (
    <Layout tone="navy">
      <div className="archive-atmosphere">
        <div className="archive-atmosphere__grain" aria-hidden="true" />

        <main className="page-content archive-stage">
          <div className="insights-header">
            <div>
              <h1 className="serif-title archive-display">Insights</h1>
              <p className="archive-lead-note">
                A quiet look at your writing rhythm, computed from each entry&apos;s story date.
              </p>
            </div>

            <select
              className="archive-select"
              value={String(selectedYear)}
              onChange={(e) =>
                setSelectedYear(e.target.value === 'all' ? 'all' : Number(e.target.value))
              }
              aria-label="Filter insights by year"
            >
              <option value="all">All Years</option>
              {insights.availableYears.map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>
          </div>

          {isLoading ? (
            <div className="archive-empty-note">
              <p>Calculating statistics…</p>
            </div>
          ) : (
            <div className="insights-sheet">
              {/* Key Figures Strip */}
              <section className="insights-metrics" aria-label="Summary metrics">
                <div className="metric-block">
                  <span className="metric-label">Total Entries</span>
                  <strong className="serif-title metric-value">{insights.totalEntries}</strong>
                  <span className="metric-sub">
                    {insights.publicCount} public · {insights.privateCount} private ·{' '}
                    {insights.draftCount} draft
                  </span>
                </div>

                <div className="metric-block">
                  <span className="metric-label">Total Words</span>
                  <strong className="serif-title metric-value">
                    {insights.totalWords.toLocaleString()}
                  </strong>
                  <span className="metric-sub">
                    ~{insights.averageWords.toLocaleString()} words / entry
                  </span>
                </div>

                <div className="metric-block">
                  <span className="metric-label">Writing Streak</span>
                  <strong className="serif-title metric-value">
                    {insights.currentStreak} {insights.currentStreak === 1 ? 'day' : 'days'}
                  </strong>
                  <span className="metric-sub">Longest streak: {insights.longestStreak} days</span>
                </div>

                <div className="metric-block">
                  <span className="metric-label">Favorite Hour</span>
                  <strong className="serif-title metric-value">
                    {insights.favoriteWritingHour !== null
                      ? formatHourLabel(insights.favoriteWritingHour)
                      : '—'}
                  </strong>
                  <span className="metric-sub">Most frequent hour of day</span>
                </div>
              </section>

              {/* Charts Row */}
              <section className="insights-charts">
                <div className="chart-panel">
                  <h2 className="chart-title">Mood Distribution</h2>
                  {insights.moodDistribution.length === 0 ? (
                    <p className="chart-empty">No mood tags recorded yet.</p>
                  ) : (
                    <div className="mood-chart-wrap">
                      <svg
                        viewBox="0 0 140 140"
                        className="mood-donut"
                        role="img"
                        aria-label="Mood distribution donut chart"
                      >
                        <circle
                          cx="70"
                          cy="70"
                          r="54"
                          fill="none"
                          stroke="rgba(244, 246, 255, 0.14)"
                          strokeWidth="18"
                        />
                        {donutSegments.map((seg) => (
                          <circle
                            key={seg.key}
                            cx="70"
                            cy="70"
                            r="54"
                            fill="none"
                            stroke={seg.color}
                            strokeWidth="18"
                            strokeDasharray={seg.dasharray}
                            strokeDashoffset={seg.dashoffset}
                            transform="rotate(-90 70 70)"
                          />
                        ))}
                      </svg>

                      <ul className="mood-legend">
                        {insights.moodDistribution.map((mood) => (
                          <li key={mood.key} className="mood-legend__item">
                            <span
                              className="mood-legend__dot"
                              style={{ backgroundColor: mood.color }}
                            />
                            <span className="mood-legend__label">{mood.label}</span>
                            <span className="mood-legend__pct">{mood.percentage}%</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>

                <div className="chart-panel">
                  <h2 className="chart-title">Monthly Activity</h2>
                  <div className="monthly-bars" role="img" aria-label="Monthly writing activity">
                    {insights.monthlyActivity.map((point) => {
                      const heightPct =
                        point.entries === 0
                          ? 4
                          : Math.max(12, Math.round((point.entries / maxMonthlyEntries) * 100));
                      return (
                        <div key={point.label} className="monthly-bar-col">
                          <span className="monthly-bar__count">
                            {point.entries > 0 ? point.entries : ''}
                          </span>
                          <div className="monthly-bar__track">
                            <div
                              className={`monthly-bar__fill${point.entries === 0 ? ' monthly-bar__fill--empty' : ''}`}
                              style={{ height: `${heightPct}%` }}
                              title={`${point.label}: ${point.entries} entries (${point.words.toLocaleString()} words)`}
                            />
                          </div>
                          <span className="monthly-bar__label">{point.label}</span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </section>

              <section className="chart-panel chart-panel--full">
                <h2 className="chart-title">Writing Hours Rhythm</h2>
                <div className="hourly-strip">
                  {insights.hourlyActivity.map((bucket) => {
                    const intensity =
                      bucket.count === 0 ? 0.14 : 0.35 + (bucket.count / maxHourlyCount) * 0.65;
                    return (
                      <div key={bucket.hour} className="hourly-cell">
                        <div
                          className="hourly-cell__bar"
                          style={{ opacity: intensity }}
                          title={`${formatHourLabel(bucket.hour)}: ${bucket.count} entries`}
                        />
                        {bucket.hour % 4 === 0 && (
                          <span className="hourly-cell__label">{bucket.hour}h</span>
                        )}
                      </div>
                    );
                  })}
                </div>
              </section>
            </div>
          )}
        </main>
      </div>
    </Layout>
  );
}
