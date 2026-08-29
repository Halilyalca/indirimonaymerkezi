import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useMutation } from "@tanstack/react-query";
import { ShieldCheck, TrendingUp, Users } from "lucide-react";
import { toast } from "sonner";
import { apiErrorMessage, apiPost } from "@/lib/api";
import { useMe, useSession } from "@/lib/session";
import type { User } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

const HIGHLIGHTS = [
  { icon: TrendingUp, text: "12 fiyat kodunda anlık kâr marjı görünürlüğü" },
  { icon: Users, text: "Personel talebi → yönetici onayı tek akışta" },
  { icon: ShieldCheck, text: "Maliyet verisi personele asla gösterilmez" },
];

export default function Login() {
  const navigate = useNavigate();
  const { data: me } = useMe();
  const { beginSession } = useSession();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  useEffect(() => {
    if (me) navigate("/", { replace: true });
  }, [me, navigate]);

  const login = useMutation({
    mutationFn: (vars: { email: string; password: string }) =>
      apiPost<User>("/auth/login", vars),
    onSuccess: async (user) => {
      await beginSession(user);
      toast.success(`Hoş geldiniz, ${user.name}`);
      navigate("/", { replace: true });
    },
    onError: (err) => toast.error(apiErrorMessage(err, "Giriş yapılamadı")),
  });

  const quick = (e: string, p: string) => {
    setEmail(e);
    setPassword(p);
    login.mutate({ email: e, password: p });
  };

  return (
    <div className="min-h-screen lg:grid lg:grid-cols-[1.05fr_1fr]" data-testid="login-page">
      <div className="relative hidden lg:flex flex-col justify-between bg-[#090D16] px-14 py-14 text-slate-100">
        <div
          className="absolute inset-0 opacity-25 bg-cover bg-center"
          style={{
            backgroundImage:
              "url(https://images.unsplash.com/photo-1758518729685-f88df7890776?crop=entropy&cs=srgb&fm=jpg&w=1200&q=70)",
          }}
        />
        <div className="absolute inset-0 bg-gradient-to-tr from-[#090D16] via-[#090D16]/90 to-transparent" />
        <div className="relative">
          <div className="flex items-center gap-3">
            <div className="grid size-11 place-items-center rounded-md bg-slate-800">
              <ShieldCheck className="size-5 text-sky-400" />
            </div>
            <span className="font-heading text-lg font-bold">İndirim Onay Merkezi</span>
          </div>
        </div>
        <div className="relative max-w-md">
          <p className="overline text-sky-400">Kurumsal Fiyat Yönetimi</p>
          <h2 className="mt-4 font-heading text-4xl font-bold leading-[1.1]">
            Her indirim talebi, marjınızı bilerek onaylanır.
          </h2>
          <ul className="mt-9 space-y-4">
            {HIGHLIGHTS.map((h) => (
              <li key={h.text} className="flex items-start gap-3 text-sm text-slate-300">
                <h.icon className="mt-0.5 size-4 shrink-0 text-sky-400" />
                {h.text}
              </li>
            ))}
          </ul>
        </div>
        <p className="relative text-xs text-slate-500">Yetkisiz erişim kayıt altına alınır.</p>
      </div>

      <div className="flex min-h-screen items-center justify-center px-6 py-12">
        <div className="w-full max-w-[400px] rise-in">
          <h1 className="font-heading text-3xl font-bold tracking-tight">Giriş Yap</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            Kurumsal hesabınızla oturum açın.
          </p>

          <form
            className="mt-8 space-y-5"
            onSubmit={(e) => {
              e.preventDefault();
              login.mutate({ email, password });
            }}
          >
            <div className="space-y-2">
              <Label htmlFor="email">E-posta</Label>
              <Input
                id="email"
                type="email"
                required
                autoComplete="username"
                placeholder="ad@firma.com"
                data-testid="login-email-input"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="password">Şifre</Label>
              <Input
                id="password"
                type="password"
                required
                autoComplete="current-password"
                placeholder="••••••••"
                data-testid="login-password-input"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </div>
            <Button
              type="submit"
              className="w-full"
              disabled={login.isPending}
              data-testid="login-submit-button"
            >
              {login.isPending ? "Giriş yapılıyor…" : "Oturum Aç"}
            </Button>
          </form>

          <div className="mt-8 rounded-lg border border-border bg-card p-4">
            <p className="overline">Hızlı Demo Girişi</p>
            <div className="mt-3 grid gap-2">
              <Button
                variant="outline"
                size="sm"
                data-testid="role-switch-admin-btn"
                onClick={() => quick("patron@firma.com", "Admin123!")}
              >
                Yönetici olarak gir — patron@firma.com
              </Button>
              <Button
                variant="outline"
                size="sm"
                data-testid="role-switch-staff-btn"
                onClick={() => quick("ayse@firma.com", "Staff123!")}
              >
                Personel olarak gir — ayse@firma.com
              </Button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
