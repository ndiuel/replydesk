import type { ReactNode } from "react";

export const CHART_COLORS = ["var(--chart-1)", "var(--chart-2)", "var(--chart-3)", "var(--chart-4)", "var(--chart-5)", "var(--chart-6)"];
export const CHANNEL_COLORS: Record<string, string> = { email: "var(--chart-4)", whatsapp: "var(--chart-5)", website: "var(--chart-2)" };

export function ChartTooltip({ active, payload, label, valueFormatter }: any) {
  if (!active || !payload || payload.length === 0) return null;
  return (
    <div className="chart-tip">
      {label != null && <div className="chart-tip-label">{label}</div>}
      <div className="chart-tip-rows">
        {payload.map((entry: any, idx: number) => {
          if (entry.value == null) return null;
          const color = entry.color || entry.payload?.fill || entry.stroke || "var(--chart-1)";
          const name = entry.name || entry.dataKey || "Value";
          const value = valueFormatter ? valueFormatter(entry.value, name, entry) : entry.value;
          return (
            <div className="chart-tip-row" key={`${name}-${idx}`}>
              <span className="chart-tip-dot" style={{ background: color }} />
              <span className="chart-tip-name">{String(name).replace(/_/g, " ")}</span>
              <span className="chart-tip-value">{value}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function ChartLegend({ items }: { items: Array<{ label: string; color: string; value?: string | number }> }) {
  return (
    <div className="chart-legend">
      {items.map((item) => (
        <span className="chart-legend-item" key={item.label}>
          <span className="chart-legend-dot" style={{ background: item.color }} />
          <span>{item.label}</span>
          {item.value !== undefined && <strong>{item.value}</strong>}
        </span>
      ))}
    </div>
  );
}

export function ChartEmpty({ children }: { children: ReactNode }) {
  return <div className="chart-empty">{children}</div>;
}

export const chartAxisProps = {
  tick: { fill: "var(--muted)", fontSize: 11.5, fontFamily: "inherit" },
  axisLine: false,
  tickLine: false,
} as const;

export const chartGridProps = {
  stroke: "var(--border)",
  strokeDasharray: "3 5",
  vertical: false,
} as const;
