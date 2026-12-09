import { Download, Search } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { apiRequest, formatTime12h, getCurrentLocalMonth } from '../../lib/api';
import type { ClassSchedule, MonthlyReportRow } from '../../types';

interface ReportsSectionProps {
  token: string;
  classes: ClassSchedule[];
}

export function ReportsSection({ token, classes }: ReportsSectionProps) {
  const [month, setMonth] = useState(getCurrentLocalMonth());
  const [classFilter, setClassFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [monthLabel, setMonthLabel] = useState('');
  const [rows, setRows] = useState<MonthlyReportRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadReports = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiRequest<{
        month: string;
        monthLabel: string;
        rows: MonthlyReportRow[];
      }>(
        `/api/admin/reports/monthly?month=${encodeURIComponent(month)}&classId=${encodeURIComponent(classFilter)}`,
        { token }
      );
      setMonthLabel(res.monthLabel);
      setRows(res.rows);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load monthly attendance report.');
    } finally {
      setLoading(false);
    }
  }, [token, month, classFilter]);

  useEffect(() => {
    void loadReports();
  }, [loadReports]);

  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter(
      (r) =>
        r.fullName.toLowerCase().includes(q) ||
        r.studentCode.toLowerCase().includes(q) ||
        r.mobile.includes(q)
    );
  }, [rows, search]);

  const handleExportCsv = () => {
    const headers = [
      'Student ID',
      'Student Name',
      'Mobile',
      'Class Schedule',
      'Status',
      `${monthLabel} Present Days`,
      `${monthLabel} Scheduled Days`,
      `${monthLabel} Percentage`,
      'Overall Present Days',
      'Overall Scheduled Days',
      'Overall Percentage',
    ];
    const escapeCsv = (val: string | number) => {
      const str = String(val);
      if (str.includes(',') || str.includes('"') || str.includes('\n')) {
        return `"${str.replace(/"/g, '""')}"`;
      }
      return str;
    };
    const lines = [
      headers.map(escapeCsv).join(','),
      ...filteredRows.map((r) =>
        [
          r.studentCode,
          r.fullName,
          r.mobile,
          r.className,
          r.isActive ? 'Active' : 'Inactive',
          r.monthly.presentDays,
          r.monthly.scheduledDays,
          `${r.monthly.percentage.toFixed(1)}%`,
          r.overall.presentDays,
          r.overall.scheduledDays,
          `${r.overall.percentage.toFixed(1)}%`,
        ]
          .map(escapeCsv)
          .join(',')
      ),
    ];

    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `kadalarasan-attendance-${month}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl sm:text-2xl font-bold text-slate-900">Monthly Attendance Reports</h2>
          <p className="text-sm text-slate-600 mt-0.5">
            Calculated via (Total Present Days / Total Scheduled Class Days) × 100.
          </p>
        </div>

        <button
          type="button"
          onClick={handleExportCsv}
          disabled={filteredRows.length === 0}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-navy-900 hover:bg-navy-800 disabled:opacity-50 text-white text-sm font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0"
        >
          <Download className="h-4 w-4" />
          Export CSV
        </button>
      </div>

      {/* Filters */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3">
        <div className="relative flex-1">
          <Search className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter report by Student ID or name..."
            className="w-full pl-10 pr-3.5 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-navy-700"
          />
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <input
            type="month"
            aria-label="Report month"
            value={month}
            onChange={(e) => {
              if (e.target.value) setMonth(e.target.value);
            }}
            className="px-3 py-2 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-navy-700"
          />

          <select
            aria-label="Filter report by class schedule"
            value={classFilter}
            onChange={(e) => setClassFilter(e.target.value)}
            className="px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-navy-700"
          >
            <option value="all">All Class Timings</option>
            {classes.map((cls) => (
              <option key={cls.id} value={cls.id}>
                {cls.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      {error && (
        <div className="p-3.5 rounded-lg bg-red-50 border border-red-200 text-sm text-red-800">
          {error}
        </div>
      )}

      {/* Report Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {loading ? (
          <div className="p-6 space-y-3">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-12 bg-slate-100 rounded animate-pulse" />
            ))}
          </div>
        ) : filteredRows.length === 0 ? (
          <div className="p-10 text-center">
            <p className="text-base font-semibold text-slate-900">No records to display</p>
            <p className="text-sm text-slate-500 mt-1">
              Add students and record attendance sessions to generate monthly percentage reports.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-semibold text-slate-600">
                  <th className="py-3 px-4">Student ID</th>
                  <th className="py-3 px-4">Student Name</th>
                  <th className="py-3 px-4">Assigned Class</th>
                  <th className="py-3 px-4 text-right">{monthLabel} Days</th>
                  <th className="py-3 px-4 text-right">{monthLabel} %</th>
                  <th className="py-3 px-4 text-right">Overall Days</th>
                  <th className="py-3 px-4 text-right">Overall %</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {filteredRows.map((row) => (
                  <tr key={row.studentId} className="hover:bg-slate-50/60 transition-colors">
                    <td className="py-3.5 px-4 font-mono tabular-nums font-semibold text-navy-900 whitespace-nowrap">
                      {row.studentCode}
                    </td>
                    <td className="py-3.5 px-4">
                      <p className="font-semibold text-slate-900">{row.fullName}</p>
                      {!row.isActive && (
                        <p className="text-xs text-red-700">Inactive account</p>
                      )}
                    </td>
                    <td className="py-3.5 px-4 whitespace-nowrap">
                      <p className="text-slate-900">{row.className}</p>
                      <p className="text-xs font-mono tabular-nums text-slate-500">
                        {row.classTiming
                          .split(' - ')
                          .map((t) => formatTime12h(t))
                          .join(' – ')}
                      </p>
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                      {row.monthly.presentDays} / {row.monthly.scheduledDays}
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono tabular-nums font-semibold text-navy-900 whitespace-nowrap">
                      {row.monthly.percentage.toFixed(1)}%
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                      {row.overall.presentDays} / {row.overall.scheduledDays}
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono tabular-nums font-semibold text-slate-900 whitespace-nowrap">
                      {row.overall.percentage.toFixed(1)}%
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
