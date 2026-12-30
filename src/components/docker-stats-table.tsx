import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import type { DockerStat } from "@/lib/types";

export function DockerStatsTable({
  docker,
  stats,
}: {
  docker: Record<string, string>;
  stats?: DockerStat[];
}) {
  const statMap = new Map((stats ?? []).map((s) => [s.name, s]));
  const entries = Object.entries(docker);
  const showStats = (stats?.length ?? 0) > 0;

  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Container</TableHead>
          <TableHead>Status</TableHead>
          {showStats && (
            <>
              <TableHead className="text-right">CPU</TableHead>
              <TableHead className="text-right">Memory</TableHead>
              <TableHead className="text-right">Net I/O</TableHead>
              <TableHead className="text-right">Restarts</TableHead>
            </>
          )}
        </TableRow>
      </TableHeader>
      <TableBody>
        {entries.length === 0 && (
          <TableRow>
            <TableCell
              colSpan={showStats ? 6 : 2}
              className="text-muted-foreground"
            >
              No container data.
            </TableCell>
          </TableRow>
        )}
        {entries.map(([name, status]) => {
          const healthy =
            status.toLowerCase().includes("healthy") ||
            status.toLowerCase().startsWith("up");
          const s = statMap.get(name);
          return (
            <TableRow key={name}>
              <TableCell className="font-mono text-xs">{name}</TableCell>
              <TableCell>
                <Badge variant={healthy ? "default" : "destructive"}>
                  {status}
                </Badge>
              </TableCell>
              {showStats && (
                <>
                  <TableCell className="text-right font-mono text-xs">
                    {s ? `${s.cpu_pct.toFixed(1)}%` : "—"}
                  </TableCell>
                  <TableCell className="text-right font-mono text-xs">
                    {s ? `${s.mem_usage} (${s.mem_pct.toFixed(1)}%)` : "—"}
                  </TableCell>
                  <TableCell className="text-right font-mono text-xs text-muted-foreground">
                    {s ? s.net_io : "—"}
                  </TableCell>
                  <TableCell className="text-right font-mono text-xs">
                    <span className={s && s.restarts > 0 ? "text-amber-500 font-semibold" : ""}>
                      {s ? s.restarts : "—"}
                    </span>
                  </TableCell>
                </>
              )}
            </TableRow>
          );
        })}
      </TableBody>
    </Table>
  );
}
