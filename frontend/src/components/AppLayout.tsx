import { useEffect, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { useTheme } from "next-themes";
import { BarChart3, Bell, BellOff, BellRing, History, LayoutDashboard, LogOut, Moon, Package, PackageSearch, Percent, ShieldAlert, ShieldCheck, Sun, TicketPercent, Upload, Users } from "lucide-react";
import { toast } from "sonner";
import { apiGet } from "@/lib/api";
import { useMe, useSession } from "@/lib/session";
import { disablePush, enablePush, isPushBlocked, isPushEnabled, isPushSupported } from "@/lib/push";
import type { Stats, User } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

interface NavItem {
  to: string;
  label: string;
  icon: typeof Package;
  adminOnly?: boolean;
}

const NAV: NavItem[] = [
  { to: "/", label: "Panel", icon: LayoutDashboard },
  { to: "/urunler", label: "Ürün & Fiyatlar", icon: Package },
  { to: "/talepler", label: "İndirim Talepleri", icon: TicketPercent },
  { to: "/yukleme", label: "Excel Yükleme", icon: Upload, adminOnly: true },
  { to: "/stok-yukleme", label: "Stok Yükleme", icon: PackageSearch, adminOnly: true },
  { to: "/iskonto-ayarlari", label: "İskonto Ayarları", icon: Percent, adminOnly: true },
  { to: "/denetim-kaydi", label: "Denetim Kaydı", icon: History, adminOnly: true },
  { to: "/rapor", label: "Marj Raporu", icon: BarChart3, adminOnly: true },
  { to: "/personel", label: "Personel Yönetimi", icon: Users, adminOnly: true },
];

export function useStats(enabled: boolean) {
  return useQuery<Stats>({
    queryKey: ["stats"],
    queryFn: () => apiGet<Stats>("/stats"),
    enabled,
    refetchInterval: 30_000,
  });
}

interface Props {
  title: string;
  subtitle?: string;
  actions?: React.ReactNode;
  children: React.ReactNode;
}

export default function AppLayout({ title, subtitle, actions, children }: Props) {
  const { data: me, isLoading } = useMe();
  const { endSession } = useSession();
  const navigate = useNavigate();
  const location = useLocation();
  const { data: stats } = useStats(Boolean(me));
  const { setTheme, resolvedTheme } = useTheme();
  const [mounted, setMounted] = useState(false);
  const [pushOn, setPushOn] = useState(false);
  const [pushBusy, setPushBusy] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (isPushSupported()) {
      isPushEnabled().then(setPushOn);
    }
  }, []);

  useEffect(() => {
    if (!isLoading && me === null) navigate("/login", { replace: true });
  }, [isLoading, me, navigate]);

  const user: User | null = me ?? null;
  const isAdmin = user?.role === "admin";
  const pending = stats?.pending ?? 0;

  const togglePush = async () => {
    if (pushBusy) return;
    setPushBusy(true);
    try {
      if (pushOn) {
        await disablePush();
        setPushOn(false);
        toast.success("Bildirimler kapatıldı");
        return;
      }
      if (isPushBlocked()) {
        toast.error(
          "Bildirimler tarayıcıda engellenmiş. Adres çubuğundaki kilit/site bilgisi simgesine tıklayıp Bildirimler iznini \"İzin Ver\" yapıp sayfayı yenileyin.",
        );
        return;
      }
      const result = await enablePush();
      if (result.ok) {
        setPushOn(true);
        toast.success("Bildirimler açıldı");
        return;
      }
      if (result.reason === "denied") {
        toast.error(
          "Bildirim izni reddedildi. Adres çubuğundaki kilit/site bilgisi simgesine tıklayıp Bildirimler iznini \"İzin Ver\" yapıp sayfayı yenileyin.",
        );
      } else if (result.reason === "unsupported") {
        toast.error("Bu tarayıcı bildirimleri desteklemiyor");
      } else if (result.reason === "dismissed") {
        toast.error("İzin penceresi kapatıldı, tekrar deneyebilirsiniz");
      } else {
        toast.error("Bildirim ayarı kurulamadı, tekrar deneyin");
      }
    } catch {
      toast.error("Bildirim ayarı değiştirilemedi");
    } finally {
      setPushBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-background lg:flex" data-testid="app-layout">
      <aside className="bg-sidebar text-sidebar-foreground lg:w-[268px] lg:shrink-0 lg:min-h-screen">
        <div className="flex items-center justify-between gap-3 px-4 py-4 sm:px-6 sm:py-6 border-b border-sidebar-border">
          <div className="flex items-center gap-3 min-w-0">
            <div className="grid size-10 shrink-0 place-items-center rounded-md bg-sidebar-accent">
              <ShieldCheck className="size-5 text-sidebar-primary" />
            </div>
            <div className="leading-tight min-w-0">
              <p className="font-heading font-bold text-[15px] truncate">İndirim Onay Merkezi</p>
              <p className="text-[11px] text-sidebar-foreground/60 truncate lg:hidden" data-testid="mobile-user-name">
                {user?.name ?? "—"} {isAdmin ? "· Yönetici" : "· Personel"}
              </p>
              <p className="hidden lg:block text-[11px] text-sidebar-foreground/60">Fiyat & Marj Yönetimi</p>
            </div>
          </div>
        </div>

        <nav className="flex gap-1 overflow-x-auto px-3 py-3 lg:flex-col lg:overflow-visible" data-testid="main-nav">
          {NAV.filter((n) => !n.adminOnly || isAdmin).map((item) => {
            const active = location.pathname === item.to;
            return (
              <Link
                key={item.to}
                to={item.to}
                data-testid={`nav-${item.to === "/" ? "panel" : item.to.slice(1)}`}
                className={cn(
                  "flex items-center gap-3 whitespace-nowrap rounded-md px-3 py-2.5 text-sm font-medium transition-colors duration-150",
                  active
                    ? "bg-sidebar-accent text-sidebar-accent-foreground"
                    : "text-sidebar-foreground/70 hover:bg-sidebar-accent/60 hover:text-sidebar-foreground",
                )}
              >
                <item.icon className="size-4 shrink-0" />
                {item.label}
                {item.to === "/talepler" && pending > 0 && (
                  <span
                    data-testid="nav-pending-count"
                    className="ml-auto rounded-full bg-red-500 px-2 py-0.5 text-[11px] font-bold text-white"
                  >
                    {pending}
                  </span>
                )}
              </Link>
            );
          })}
        </nav>

        <div className="hidden lg:block px-5 py-5 mt-auto border-t border-sidebar-border">
          <p className="overline text-sidebar-foreground/50">Oturum</p>
          <p className="mt-1.5 text-sm font-semibold" data-testid="sidebar-user-name">
            {user?.name ?? "—"}
          </p>
          <p className="text-xs text-sidebar-foreground/60" data-testid="sidebar-user-role">
            {isAdmin ? "Yönetici (Admin)" : "Satış Personeli"}
          </p>
        </div>
      </aside>

      <main className="flex-1 min-w-0">
        <header className="sticky top-0 z-10 flex flex-wrap items-center gap-3 sm:gap-4 border-b border-border bg-card/85 backdrop-blur-md px-4 py-3 sm:px-6 sm:py-4">
          <div className="min-w-0">
            <h1 className="font-heading text-xl sm:text-2xl font-bold tracking-tight truncate" data-testid="page-title">
              {title}
            </h1>
            {subtitle && <p className="text-sm text-muted-foreground">{subtitle}</p>}
          </div>
          <div className="ml-auto flex flex-wrap items-center justify-end gap-2">
            {actions}
            <Button
              variant="outline"
              size="icon-sm"
              aria-label="Koyu / açık mod"
              data-testid="theme-toggle-button"
              onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}
            >
              {mounted && resolvedTheme === "dark" ? (
                <Sun className="size-4" />
              ) : (
                <Moon className="size-4" />
              )}
            </Button>
            {isPushSupported() && (
              <Button
                variant="outline"
                size="icon-sm"
                aria-label={pushOn ? "Bildirimleri kapat" : "Bildirimleri aç"}
                title={
                  pushOn
                    ? "Bildirimler açık — kapatmak için tıklayın"
                    : mounted && isPushBlocked()
                      ? "Bildirimler tarayıcıda engellenmiş — tarayıcı ayarlarından açmanız gerekiyor"
                      : "Bildirimleri açmak için tıklayın"
                }
                data-testid="push-toggle-button"
                disabled={pushBusy}
                onClick={togglePush}
              >
                {pushOn ? (
                  <BellRing className="size-4 text-sky-600" />
                ) : mounted && isPushBlocked() ? (
                  <ShieldAlert className="size-4 text-amber-600" />
                ) : (
                  <BellOff className="size-4" />
                )}
              </Button>
            )}
            <Link
              to="/talepler"
              data-testid="admin-notification-bell"
              aria-label="Bildirimler"
              className="relative grid size-9 shrink-0 place-items-center rounded-md border border-border bg-card transition-colors duration-150 hover:bg-muted"
            >
              <Bell className="size-4" />
              {pending > 0 && (
                <span className="absolute -right-1 -top-1 grid min-w-[18px] animate-pulse place-items-center rounded-full bg-red-500 px-1 text-[10px] font-bold text-white">
                  {pending}
                </span>
              )}
            </Link>
            <Button
              variant="outline"
              size="sm"
              data-testid="logout-button"
              onClick={async () => {
                await endSession();
                navigate("/login", { replace: true });
              }}
            >
              <LogOut className="size-4" />
              <span className="hidden sm:inline">Çıkış</span>
            </Button>
          </div>
        </header>
        <div className="px-4 py-4 sm:px-6 sm:py-6 rise-in">{children}</div>
      </main>
    </div>
  );
}
