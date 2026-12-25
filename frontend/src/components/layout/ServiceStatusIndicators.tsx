"use client";

import type {
  BackendHealthStatus,
  DatabaseHealthStatus,
} from "@/hooks/use-service-health";

interface ServiceStatusIndicatorsProps {
  backendStatus: BackendHealthStatus;
  databaseStatus: DatabaseHealthStatus;
  lastCheckedAt: Date | null;
  onStatusClick?: () => void;
}

function getDotClass(status: BackendHealthStatus | DatabaseHealthStatus): string {
  switch (status) {
    case "live":
      return "bg-[#287A50]";
    case "down":
      return "bg-[#C43D32]";
    case "checking":
    case "unknown":
    default:
      return "bg-[#D99A38] animate-pulse";
  }
}

function formatLabel(status: BackendHealthStatus | DatabaseHealthStatus): string {
  switch (status) {
    case "live":
      return "Live";
    case "down":
      return "Down";
    case "unknown":
      return "Unknown";
    case "checking":
    default:
      return "Checking";
  }
}

export function ServiceStatusIndicators({
  backendStatus,
  databaseStatus,
  lastCheckedAt,
  onStatusClick,
}: ServiceStatusIndicatorsProps) {
  const backendLabel = formatLabel(backendStatus);
  const databaseLabel = formatLabel(databaseStatus);
  const checkedStr = lastCheckedAt
    ? `Last checked: ${lastCheckedAt.toLocaleTimeString([], {
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
      })}`
    : "Checking service health";

  const tooltip = `Backend: ${backendLabel} | Database: ${databaseLabel} (${checkedStr})`;

  return (
    <button
      type="button"
      onClick={onStatusClick}
      title={tooltip}
      aria-label={tooltip}
      data-testid="service-status-indicators"
      className="flex shrink-0 items-center gap-1.5 rounded-xl border border-[#F3E9DC] bg-[#FFFCF7] px-2 py-1 text-[11px] font-medium text-[#29231F] transition-colors hover:border-[#F47721]/50 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#F47721] sm:gap-2.5 sm:px-2.5"
    >
      <span
        data-testid="backend-status-indicator"
        data-status={backendStatus}
        className="flex items-center gap-1"
      >
        <span
          aria-hidden="true"
          className={`h-2 w-2 rounded-full ${getDotClass(backendStatus)}`}
        />
        <span className="hidden sm:inline">Backend</span>
        <span className="sm:hidden">API</span>
      </span>

      <span aria-hidden="true" className="h-3 w-px bg-[#F3E9DC]" />

      <span
        data-testid="database-status-indicator"
        data-status={databaseStatus}
        className="flex items-center gap-1"
      >
        <span
          aria-hidden="true"
          className={`h-2 w-2 rounded-full ${getDotClass(databaseStatus)}`}
        />
        <span className="hidden sm:inline">Database</span>
        <span className="sm:hidden">DB</span>
      </span>
    </button>
  );
}
