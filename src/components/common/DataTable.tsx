import React, { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Download, FileSpreadsheet, Search } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { exportToExcel, exportToPDF, ExportColumn } from '@/lib/exportUtils';
import { useAppStore } from '@/store/appStore';

export interface ColumnDef<T> {
  key: string;
  header: string;
  align?: 'left' | 'right' | 'center';
  render?: (row: T) => React.ReactNode;
  exportValue?: (row: T) => string | number;
}

interface DataTableProps<T extends Record<string, any>> {
  data: T[];
  columns: ColumnDef<T>[];
  loading?: boolean;
  searchPlaceholder?: string;
  title?: string;
  exportFilename?: string;
  pageSize?: number;
  toolbar?: React.ReactNode;
  emptyText?: string;
}

export function DataTable<T extends Record<string, any>>({
  data,
  columns,
  loading = false,
  searchPlaceholder,
  title = 'Report',
  exportFilename = 'rice-mill-export',
  pageSize = 10,
  toolbar,
  emptyText,
}: DataTableProps<T>) {
  const { t } = useAppStore();
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return data;
    return data.filter((row) =>
      Object.values(row).some((val) => {
        if (val == null) return false;
        if (typeof val === 'object') return JSON.stringify(val).toLowerCase().includes(q);
        return String(val).toLowerCase().includes(q);
      })
    );
  }, [data, query]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const paged = useMemo(() => {
    const start = (safePage - 1) * pageSize;
    return filtered.slice(start, start + pageSize);
  }, [filtered, safePage, pageSize]);

  const buildExport = () => {
    const cols: ExportColumn[] = columns
      .filter((c) => c.key !== 'actions')
      .map((c) => ({ header: c.header, key: c.key }));
    const rows = filtered.map((r) => {
      const obj: Record<string, unknown> = {};
      columns
        .filter((c) => c.key !== 'actions')
        .forEach((c) => {
          obj[c.key] = c.exportValue ? c.exportValue(r) : r[c.key] ?? '';
        });
      return obj;
    });
    return { cols, rows };
  };

  return (
    <div className="erp-card overflow-hidden">
      <div className="p-4 border-b border-border/70 flex flex-wrap items-center justify-between gap-3 bg-slate-50/50">
        <div className="relative flex-1 min-w-[200px] max-w-sm">
          <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <Input
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setPage(1);
            }}
            placeholder={searchPlaceholder || t('search')}
            className="pl-9 h-9 bg-card"
          />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {toolbar}
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              const { cols, rows } = buildExport();
              exportToExcel(exportFilename, title, cols, rows);
            }}
          >
            <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-700" />
            <span className="hidden sm:inline">{t('exportExcel')}</span>
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              const { cols, rows } = buildExport();
              exportToPDF(title, `${filtered.length} records`, exportFilename, cols, rows);
            }}
          >
            <Download className="h-3.5 w-3.5 text-rose-600" />
            <span className="hidden sm:inline">{t('exportPdf')}</span>
          </Button>
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-sm text-left">
          <thead className="bg-slate-100/80 text-slate-600 text-[11px] uppercase tracking-wider font-semibold border-b">
            <tr>
              {columns.map((col) => (
                <th
                  key={col.key}
                  className={`px-4 py-3 whitespace-nowrap ${
                    col.align === 'right' ? 'text-right' : col.align === 'center' ? 'text-center' : 'text-left'
                  }`}
                >
                  {col.header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-border/60">
            {loading ? (
              <tr>
                <td colSpan={columns.length} className="py-12 text-center text-muted-foreground">
                  <div className="inline-flex items-center gap-2">
                    <span className="h-4 w-4 rounded-full border-2 border-primary border-t-transparent animate-spin" />
                    {t('loading')}
                  </div>
                </td>
              </tr>
            ) : paged.length === 0 ? (
              <tr>
                <td colSpan={columns.length} className="py-12 text-center text-muted-foreground">
                  {emptyText || t('noRecords')}
                </td>
              </tr>
            ) : (
              paged.map((row, idx) => (
                <tr key={(row.id as string) || idx} className="hover:bg-emerald-50/35 transition-colors">
                  {columns.map((col) => (
                    <td
                      key={col.key}
                      className={`px-4 py-3 whitespace-nowrap ${
                        col.align === 'right' ? 'text-right' : col.align === 'center' ? 'text-center' : 'text-left'
                      }`}
                    >
                      {col.render ? col.render(row) : (row[col.key] ?? '-')}
                    </td>
                  ))}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <div className="px-4 py-3 border-t border-border/70 flex items-center justify-between text-xs text-muted-foreground bg-slate-50/40">
        <span>
          Showing {filtered.length === 0 ? 0 : (safePage - 1) * pageSize + 1}–
          {Math.min(safePage * pageSize, filtered.length)} of {filtered.length}
        </span>
        <div className="flex items-center gap-1">
          <Button variant="outline" size="sm" disabled={safePage <= 1} onClick={() => setPage((p) => Math.max(1, p - 1))}>
            <ChevronLeft className="h-3.5 w-3.5" />
          </Button>
          <span className="px-2 font-medium text-slate-700">
            {safePage} / {totalPages}
          </span>
          <Button
            variant="outline"
            size="sm"
            disabled={safePage >= totalPages}
            onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
          >
            <ChevronRight className="h-3.5 w-3.5" />
          </Button>
        </div>
      </div>
    </div>
  );
}
