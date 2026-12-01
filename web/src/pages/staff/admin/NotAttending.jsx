// Admin "Not attending" tab: associates who answered "No" on the registration form. No passes, just their response.
import { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, Search, UserX } from 'lucide-react';
import { Avatar, Input, cx } from '../../../components/ui.jsx';
import { EmptyState, Panel } from '../adminKit.jsx';
import { Skeleton, formatTime, useDebounced } from '../shared.jsx';
import { ErrorBlock, fmt, formatDate } from './common.jsx';

const PAGE_SIZE = 12;
const TH = 'sticky top-0 z-[1] h-11 bg-slate-50 px-4 first:pl-5 text-left text-[11px] font-semibold uppercase tracking-wider text-ink-500 border-b border-slate-200';
const TD = 'px-4 first:pl-5 py-3 border-b border-slate-100 align-middle';

export default function NotAttending({ call }) {
  const [search, setSearch] = useState('');
  const q = useDebounced(search.trim(), 300);
  const [paging, setPaging] = useState({ q, page: 1 });
  const page = paging.q === q ? paging.page : 1;
  if (paging.q !== q) setPaging({ q, page: 1 });
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [reload, setReload] = useState(0);

  useEffect(() => {
    const ctrl = new AbortController();
    setLoading(true);
    call(`/admin/not-attending?${new URLSearchParams({ search: q, page: String(page), limit: String(PAGE_SIZE) })}`, { signal: ctrl.signal })
      .then((d) => { setData(d); setError(''); })
      .catch((e) => { if (e.name !== 'AbortError') setError(e.message || 'Could not load the list.'); })
      .finally(() => { if (!ctrl.signal.aborted) setLoading(false); });
    return () => ctrl.abort();
  }, [call, q, page, reload]);

  return (
    <div className="animate-fade-up">
      <Panel bodyClassName="p-0">
        <div className="flex flex-col sm:flex-row sm:items-center gap-3 px-4 sm:px-5 py-4 border-b border-slate-100">
          <div className="flex-1 min-w-0 sm:max-w-md">
            <Input icon={Search} type="search" value={search} onChange={(e) => setSearch(e.target.value)} className="h-10"
              placeholder="Search name, employee code or number" aria-label="Search not attending" />
          </div>
          <p className="text-sm text-ink-500 sm:ml-auto">Associates who said <strong className="text-ink-800">No</strong> to attending. No pass is issued.</p>
        </div>

        {error ? <ErrorBlock message={error} onRetry={() => setReload((r) => r + 1)} /> : !data ? (
          <div className="divide-y divide-slate-100">{Array.from({ length: 6 }, (_, i) => <div key={i} className="flex items-center gap-4 px-5 h-14"><Skeleton className="size-9 rounded-full" /><Skeleton className="h-3.5 w-48" /></div>)}</div>
        ) : data.items.length === 0 ? (
          <EmptyState icon={q ? Search : UserX} title={q ? 'No match' : 'No one has declined yet'}>
            {q ? `Nothing matches “${q}”.` : 'Associates who answer “No” on the form appear here.'}
          </EmptyState>
        ) : (
          <div className={cx('overflow-x-auto transition-opacity', loading && 'opacity-60')}>
            <table className="w-full min-w-[40rem] text-sm border-separate border-spacing-0">
              <thead>
                <tr>
                  <th className={TH}>Associate</th>
                  <th className={TH}>Employee ID</th>
                  <th className={TH}>Designation</th>
                  <th className={TH}>WhatsApp number</th>
                  <th className={TH}>Responded</th>
                </tr>
              </thead>
              <tbody>
                {data.items.map((r) => (
                  <tr key={r.id} className="hover:bg-slate-50">
                    <td className={TD}>
                      <div className="flex items-center gap-3 min-w-0">
                        <Avatar name={r.fullName} size="size-9 shrink-0 text-xs" />
                        <span className="font-semibold text-ink-900 truncate">{r.fullName}</span>
                      </div>
                    </td>
                    <td className={cx(TD, 'font-mono text-xs font-medium text-ink-700')}>{r.employeeCode}</td>
                    <td className={cx(TD, 'text-ink-700')}>{r.designation || '—'}</td>
                    <td className={cx(TD, 'tabular-nums text-ink-700')}>{r.phone}</td>
                    <td className={cx(TD, 'text-ink-600 tabular-nums')} title={formatTime(r.updatedAt)}>{formatDate(r.updatedAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {data && !error && data.total > 0 && (
          <div className="flex items-center gap-3 px-4 sm:px-5 py-3 border-t border-slate-100 text-sm">
            <p className="text-ink-500 tabular-nums">
              Showing <span className="font-semibold text-ink-900">{fmt((data.page - 1) * PAGE_SIZE + 1)}–{fmt(Math.min(data.page * PAGE_SIZE, data.total))}</span> of <span className="font-semibold text-ink-900">{fmt(data.total)}</span>
            </p>
            {data.pages > 1 && (
              <div className="ml-auto flex items-center gap-1">
                <PageBtn disabled={page <= 1 || loading} onClick={() => setPaging({ q, page: page - 1 })} label="Previous page"><ChevronLeft className="size-4" /></PageBtn>
                <span className="px-2 tabular-nums text-ink-600">{page} / {data.pages}</span>
                <PageBtn disabled={page >= data.pages || loading} onClick={() => setPaging({ q, page: page + 1 })} label="Next page"><ChevronRight className="size-4" /></PageBtn>
              </div>
            )}
          </div>
        )}
      </Panel>
    </div>
  );
}

function PageBtn({ children, label, ...props }) {
  return (
    <button type="button" aria-label={label} {...props}
      className="grid size-9 place-items-center rounded-lg text-ink-700 ring-1 ring-slate-200 bg-white hover:bg-slate-50 disabled:opacity-40 disabled:pointer-events-none">
      {children}
    </button>
  );
}
