import { Lock } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import type { CertInfo } from "@/lib/types";

export function CertsCard({ certs }: { certs?: CertInfo[] }) {
  if (!certs || certs.length === 0) return null;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-sm font-medium">
          <Lock className="h-4 w-4 text-muted-foreground" />
          TLS Certificates
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-2 text-sm">
        {certs.map((c) => {
          const invalid = c.days_left < 0;
          const critical = !invalid && c.days_left < 14;
          const warn = !invalid && !critical && c.days_left < 30;
          return (
            <div
              key={c.domain}
              className="flex items-center justify-between gap-4 rounded-md border px-3 py-2"
            >
              <div className="min-w-0">
                <div className="truncate font-mono text-xs font-medium">
                  {c.domain}
                </div>
                {c.expires && (
                  <div className="text-[11px] text-muted-foreground">
                    Expires {c.expires}
                  </div>
                )}
              </div>
              <Badge
                variant={
                  invalid || critical
                    ? "destructive"
                    : warn
                      ? "secondary"
                      : "default"
                }
              >
                {invalid ? "error" : `${c.days_left}d left`}
              </Badge>
            </div>
          );
        })}
      </CardContent>
    </Card>
  );
}
