"use client";

import { useEffect, useState } from "react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

function useMounted() {
  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    const id = requestAnimationFrame(() => setMounted(true));
    return () => cancelAnimationFrame(id);
  }, []);
  return mounted;
}

const tooltipStyle = {
  backgroundColor: "#172033",
  borderColor: "#263244",
  borderRadius: "6px",
  fontSize: "12px",
  color: "#F8FAFC",
};

export function RevenueTrendChart({
  data,
}: {
  data: Array<{
    date: string;
    revenueRupees: number;
    previousMonthRupees: number;
    orders: number;
  }>;
}) {
  const mounted = useMounted();
  if (!mounted)
    return (
      <div className="h-[240px] w-full animate-pulse rounded-md bg-[var(--bg-elevated)]" />
    );

  return (
    <div className="h-[240px] w-full">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 8, right: 8, left: -4, bottom: 0 }}>
          <defs>
            <linearGradient id="revCurrent" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor="#6366F1" stopOpacity={0.32} />
              <stop offset="95%" stopColor="#6366F1" stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid strokeDasharray="3 3" stroke="#263244" vertical={false} />
          <XAxis
            dataKey="date"
            stroke="#94A3B8"
            fontSize={11}
            tickLine={false}
            axisLine={false}
          />
          <YAxis
            stroke="#94A3B8"
            fontSize={11}
            tickLine={false}
            axisLine={false}
            tickFormatter={(v) => `₹${Math.round(v / 100000)}L`}
          />
          <Tooltip contentStyle={tooltipStyle} />
          <Area
            type="monotone"
            dataKey="previousMonthRupees"
            name="Previous 30d (₹)"
            stroke="#64748B"
            strokeDasharray="4 4"
            fill="none"
            strokeWidth={1.5}
          />
          <Area
            type="monotone"
            dataKey="revenueRupees"
            name="Current 30d (₹)"
            stroke="#6366F1"
            fillOpacity={1}
            fill="url(#revCurrent)"
            strokeWidth={2}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

export function OrderDistributionChart({
  data,
}: {
  data: Array<{ status: string; count: number; fill: string }>;
}) {
  const mounted = useMounted();
  if (!mounted)
    return (
      <div className="h-[240px] w-full animate-pulse rounded-md bg-[var(--bg-elevated)]" />
    );

  return (
    <div className="h-[240px] w-full flex flex-col justify-between">
      <div className="h-[175px] w-full">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie
              data={data}
              dataKey="count"
              nameKey="status"
              innerRadius={48}
              outerRadius={72}
              paddingAngle={3}
              stroke="none"
            >
              {data.map((entry) => (
                <Cell key={entry.status} fill={entry.fill} />
              ))}
            </Pie>
            <Tooltip contentStyle={tooltipStyle} />
          </PieChart>
        </ResponsiveContainer>
      </div>
      <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-[11px]">
        {data.map((item) => (
          <div key={item.status} className="flex items-center justify-between gap-1.5">
            <span className="flex items-center gap-1.5 text-[var(--text-secondary)] truncate">
              <span
                className="h-2 w-2 rounded-full shrink-0"
                style={{ backgroundColor: item.fill }}
              />
              {item.status}
            </span>
            <span className="font-medium tabular-nums text-[var(--text-primary)]">
              {item.count}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

export function PaymentFailureChart({
  data,
}: {
  data: Array<{ cause: string; count: number; amountPaise?: number }>;
}) {
  const mounted = useMounted();
  if (!mounted)
    return (
      <div className="h-[220px] w-full animate-pulse rounded-md bg-[var(--bg-elevated)]" />
    );

  return (
    <div className="h-[220px] w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart
          data={data}
          layout="vertical"
          margin={{ top: 4, right: 16, left: 20, bottom: 4 }}
        >
          <CartesianGrid strokeDasharray="3 3" stroke="#263244" horizontal={false} />
          <XAxis
            type="number"
            stroke="#94A3B8"
            fontSize={11}
            tickLine={false}
            axisLine={false}
          />
          <YAxis
            dataKey="cause"
            type="category"
            width={145}
            stroke="#94A3B8"
            fontSize={11}
            tickLine={false}
            axisLine={false}
          />
          <Tooltip contentStyle={tooltipStyle} />
          <Bar
            dataKey="count"
            name="Failed Txns"
            fill="#EF4444"
            radius={[0, 4, 4, 0]}
            barSize={14}
          />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export function StockForecastChart({
  data,
}: {
  data: Array<Record<string, string | number>>;
}) {
  const mounted = useMounted();
  if (!mounted)
    return (
      <div className="h-[210px] w-full animate-pulse rounded-md bg-[var(--bg-elevated)]" />
    );

  const first = data[0] ?? {};
  const label1 = String(first.sku1Name ?? "SKU-1");
  const label2 = String(first.sku2Name ?? "SKU-2");
  const label3 = String(first.sku3Name ?? "SKU-3");

  return (
    <div className="h-[210px] w-full">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#263244" vertical={false} />
          <XAxis
            dataKey="day"
            stroke="#94A3B8"
            fontSize={11}
            tickLine={false}
            axisLine={false}
          />
          <YAxis stroke="#94A3B8" fontSize={11} tickLine={false} axisLine={false} />
          <Tooltip contentStyle={tooltipStyle} />
          <Area
            type="monotone"
            dataKey="sku1"
            name={label1}
            stroke="#EF4444"
            fill="#EF4444"
            fillOpacity={0.14}
            strokeWidth={2}
          />
          <Area
            type="monotone"
            dataKey="sku2"
            name={label2}
            stroke="#F59E0B"
            fill="#F59E0B"
            fillOpacity={0.14}
            strokeWidth={2}
          />
          <Area
            type="monotone"
            dataKey="sku3"
            name={label3}
            stroke="#8B5CF6"
            fill="#8B5CF6"
            fillOpacity={0.14}
            strokeWidth={2}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}
