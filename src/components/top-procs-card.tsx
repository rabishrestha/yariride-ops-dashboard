import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import type { ProcessInfo } from "@/lib/types";

export function TopProcsCard({ procs }: { procs?: ProcessInfo[] }) {
  if (!procs || procs.length === 0) return null;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-sm font-medium">
          Top processes (by memory)
        </CardTitle>
      </CardHeader>
      <CardContent>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Process</TableHead>
              <TableHead className="text-right">PID</TableHead>
              <TableHead className="text-right">CPU</TableHead>
              <TableHead className="text-right">Mem</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {procs.map((p) => (
              <TableRow key={`${p.pid}-${p.name}`}>
                <TableCell className="font-mono text-xs">{p.name}</TableCell>
                <TableCell className="text-right font-mono text-xs text-muted-foreground">
                  {p.pid}
                </TableCell>
                <TableCell className="text-right font-mono text-xs">
                  {p.cpu_pct.toFixed(1)}%
                </TableCell>
                <TableCell className="text-right font-mono text-xs">
                  {p.mem_mb} MB ({p.mem_pct.toFixed(1)}%)
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  );
}
